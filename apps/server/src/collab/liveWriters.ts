import * as Y from "yjs";
import type { NoteCodec } from "../../../../packages/markdown-yjs/src/index.ts";
import { DOC_BLOCKS_FRAGMENT } from "../../../../packages/protocol/src/index.ts";
import { type CommitWriters, type Writer, Writers } from "../commitWriters.ts";
import { ImageMentions } from "../images/imageMentions.ts";
import { vaultImage } from "../images/noteImages.ts";
import type { Peer, PeerChange } from "./room.ts";

/** The images of a note that people have open. */
export interface LiveImages {
	/** All it shows right now. */
	readonly shown: ReadonlySet<string>;
	/** Those that somebody with the whole vault put in since the note was last saved. */
	readonly brought: ReadonlySet<string>;
}

/** A document that was found with changes nobody had saved. */
export interface FoundDocument {
	readonly doc: Y.Doc;
	/** What the note's file said. */
	readonly saved: string;
}

/** Nobody knows who: they count as somebody who was given single notes. */
const SOMEBODY: Writer = { access: "note" };

function haveTheVault(writers: CommitWriters): boolean {
	const isGuest = ({ access }: Writer) => access !== "vault";
	return writers.length > 0 && !writers.some(isGuest);
}

function imagesOf(doc: Y.Doc): Set<string> {
	const blocks = doc.getXmlFragment(DOC_BLOCKS_FRAGMENT);
	const elements = blocks.querySelectorAll("image") as Y.XmlElement[];
	const addresses = elements.map((element) => element.getAttribute("url"));
	return new Set(addresses.flatMap((address) => vaultImage(address) ?? []));
}

type Struct = Y.Item | Y.GC;

/** What a change added with one client id. */
interface Added {
	readonly client: number;
	readonly structs: readonly Struct[];
}

function added({ before, after }: PeerChange): Added[] {
	return [...after.store.clients].flatMap(([client, structs]) => {
		const known = Y.getState(before.store, client);
		if (known === Y.getState(after.store, client)) return [];
		return [{ client, structs: structs.slice(Y.findIndexSS(structs, known)) }];
	});
}

/** The image of the vault an entry of the document is the address of. */
function imageAt(struct: Struct): string | null {
	if (!(struct instanceof Y.Item)) return null;
	const { parent, parentSub, content } = struct;
	const isAddress = parentSub === "url" && parent instanceof Y.XmlElement;
	if (!isAddress || parent.nodeName !== "image") return null;
	return vaultImage(content.getContent().at(-1));
}

/**
 * Who changed an open note since it was last saved, and which images of the vault are in it
 * because somebody with the whole vault put them there (TOL-659, ADR 0357). Guests may load only
 * those, because a guest can write any address into the note.
 *
 * Whose a change is depends on who sent it, and on the client ids it was made with: after the
 * server crashed, the page of an owner can send what a guest had written before.
 */
export class LiveWriters {
	private readonly codec: Pick<NoteCodec, "read">;
	private readonly people = new Writers();
	private readonly brought = new Set<string>();
	/** What guests put in while the note is open. Whoever undoes a deletion puts nothing in. */
	private readonly foreign = new Set<string>();

	constructor(codec: Pick<NoteCodec, "read">) {
		this.codec = codec;
	}

	/** The note was opened with changes from before that are in no commit. */
	found({ doc, saved }: FoundDocument): void {
		const mentions = new ImageMentions(saved);
		this.people.add([SOMEBODY]);
		for (const image of imagesOf(doc)) {
			if (!mentions.has(image)) this.foreign.add(image);
		}
	}

	/** Asked about every change of a peer, right before the document gets it. */
	changing(change: PeerChange): void {
		const { peer, before, ids } = change;
		const parts = added(change);
		const isOfVault = haveTheVault(peer.writers);
		const isOwn = isOfVault && parts.every(({ client }) => ids.has(client));
		const images = parts.flatMap(({ structs }) =>
			structs.flatMap((struct) => imageAt(struct) ?? []),
		);
		this.putIn(this.newTo(before, images), isOwn);
		if (!isOwn && parts.length > 0) this.people.add([SOMEBODY]);
		if (isOfVault) this.forgetRemoved(change);
	}

	/** The document changed. Its origin is the peer the change came from. */
	edited(origin: unknown): void {
		this.people.add((origin as Peer | null)?.writers ?? [SOMEBODY]);
	}

	imagesIn(doc: Y.Doc): LiveImages {
		const shown = imagesOf(doc);
		const brought = [...this.brought].filter((image) => shown.has(image));
		return { shown, brought: new Set(brought) };
	}

	/**
	 * For the commit of what `doc` says: everyone who had a part in it, forgotten here. An image
	 * that a guest has cut is kept in mind, because they may paste it somewhere else.
	 */
	take(doc: Y.Doc): Writer[] {
		const images = [...this.imagesIn(doc).brought];
		for (const image of images) this.brought.delete(image);
		const putIn: Writer[] = images.length ? [{ access: "vault", images }] : [];
		return [...this.people.take(), ...putIn];
	}

	/** Takes back what was meant for a commit that didn't come to be, or not in the note. */
	giveBack(writers: CommitWriters, doc: Y.Doc): void {
		const shown = imagesOf(doc);
		this.people.add(writers.filter(({ images }) => !images));
		for (const image of writers.flatMap(({ images }) => images ?? [])) {
			if (shown.has(image)) this.brought.add(image);
		}
	}

	/** Those the note didn't name before. The others were moved or got another size. */
	private newTo(before: Y.Doc, images: readonly string[]): string[] {
		const unknown = images.filter((image) => !this.brought.has(image));
		if (unknown.length === 0) return [];
		const mentions = new ImageMentions(this.codec.read(before));
		return unknown.filter((image) => !mentions.has(image));
	}

	private putIn(images: readonly string[], isOwn: boolean): void {
		const isTheirs = !isOwn || images.some((image) => this.foreign.has(image));
		if (isTheirs && images.length > 0) this.people.add([SOMEBODY]);
		for (const image of images) {
			if (isTheirs) this.foreign.add(image);
			else this.brought.add(image);
		}
	}

	/** What somebody of the vault takes out again is not theirs any more when it comes back. */
	private forgetRemoved({ before, after }: PeerChange): void {
		if (this.brought.size === 0) return;
		const kept = imagesOf(after);
		for (const image of imagesOf(before)) {
			if (!kept.has(image)) this.brought.delete(image);
		}
	}
}
