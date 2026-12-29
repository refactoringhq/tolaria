import { WebSocket } from "ws";
import * as Y from "yjs";
import {
	CollabProvider,
	type SocketLike,
} from "../../../packages/collab-client/src/collabProvider.ts";
import {
	type CollabAccess,
	type CollabTicketResponse,
	type ListResponse,
	ROUTES,
} from "../../../packages/protocol/src/index.ts";
import { bearer, TOKEN } from "./accessHelpers.ts";
import { codec } from "./collabHelpers.ts";
import type { ServedVault } from "./servedVault.ts";

interface Opening {
	path: string;
	credential?: string;
	access?: CollabAccess;
}

/** One note open in somebody's editor. */
export interface OpenNote {
	readonly provider: CollabProvider;
	/** The code the server closes the websocket with. */
	readonly closed: Promise<number>;
	readonly socket: WebSocket;
	/** The note as this editor has it. */
	text(): string;
	/** Types at the start of the note's title, or of the paragraph with these words. */
	type(text: string, words?: string): void;
}

/** The first paragraph that says something, or the first of all: the title. */
function paragraphWith(doc: Y.Doc, words = ""): Y.XmlText {
	const texts = doc
		.getXmlFragment("blocks")
		.createTreeWalker((node) => node instanceof Y.XmlText);
	for (const text of texts)
		if (String(text).includes(words)) return text as Y.XmlText;
	throw new Error(`The note doesn't say: ${words}`);
}

/** Notes that tests open for live editing on a served vault. */
export class OpenNotes {
	private readonly served: ServedVault;
	private readonly providers: CollabProvider[] = [];

	constructor(served: ServedVault) {
		this.served = served;
	}

	close(): void {
		for (const provider of this.providers) provider.destroy();
	}

	async docIdOf(path: string): Promise<string> {
		const { files } = await this.served.json<ListResponse>({
			path: "/v1/files",
		});
		return files.find((file) => file.path === path)?.docId ?? "";
	}

	/** Where a browser opens the note: the address carries a collab ticket. */
	async addressFor({
		path,
		credential = TOKEN,
		access = "write",
	}: Opening): Promise<string> {
		const issued = await this.served.post<CollabTicketResponse>({
			path: ROUTES.collabTickets,
			body: { docId: await this.docIdOf(path), access },
			credential,
		});
		return this.websocketUrl(`${issued.path}?ticket=${issued.ticket}`);
	}

	websocketUrl(address: string): string {
		return `${this.served.origin.replace("http", "ws")}${address}`;
	}

	/** Opens a note the way a browser does. */
	async open(opening: Opening): Promise<OpenNote> {
		return this.follow(new WebSocket(await this.addressFor(opening)));
	}

	/** Opens a note with the credential on the upgrade, as the front end does for its people. */
	async openWithHeader({
		docId,
		credential,
	}: {
		docId: string;
		credential: string;
	}): Promise<OpenNote> {
		const url = this.websocketUrl(`${ROUTES.collabDocs}/${docId}`);
		return this.follow(new WebSocket(url, { headers: bearer(credential) }));
	}

	/** An editor on a websocket; it does not come back once the websocket is closed. */
	private follow(socket: WebSocket): OpenNote {
		const doc = new Y.Doc();
		const once = [socket as unknown as SocketLike];
		const provider = new CollabProvider({
			doc,
			openSocket: async () => once.pop() ?? new Promise(() => {}),
		});
		this.providers.push(provider);
		socket.on("error", () => {});
		return {
			provider,
			socket,
			closed: new Promise((resolve) => socket.on("close", resolve)),
			text: () => codec.read(doc),
			type: (text, words) => paragraphWith(doc, words).insert(0, text),
		};
	}
}

/** The status an upgrade is refused with, or 101 when it is let in. */
export function upgradeStatus(socket: WebSocket): Promise<number> {
	return new Promise((resolve) => {
		socket.on("unexpected-response", (_request, response) =>
			resolve(response.statusCode ?? 0),
		);
		socket.on("open", () => resolve(101));
		socket.on("error", () => {});
	});
}
