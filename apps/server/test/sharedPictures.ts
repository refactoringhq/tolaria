import type { AccessRole } from "../../../packages/protocol/src/index.ts";
import { ACCESS_LINK_SUBJECT_PREFIX } from "../../../packages/protocol/src/index.ts";
import type { CollabOptions } from "../src/server.ts";
import { TOKEN } from "./accessHelpers.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

/** A vault in which one note is shared and another one is not, each with an image. */

export const NOTE = "plans/trip.md";
export const PRIVATE_NOTE = "private/salaries.md";
/** The image of the shared note. */
export const LOGO = "attachments/logo.png";
/** The image of the other one. */
export const SALARY = "attachments/salary.png";
/** An image that is in no note. */
export const UNUSED = "attachments/unused.png";

/** What no text has: a NUL, and bytes that are no characters in UTF-8. */
export const PIXELS = Uint8Array.of(
	...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
	...[0x00, 0xff, 0xfe, 0xc3, 0x28, 0x80],
);

const showing = (...images: string[]): string =>
	images.map((image) => `![a picture](${image})\n`).join("\n");
/** The shared note, with these images at its end. */
export const trip = (...images: string[]): string =>
	`${TRIP}\n${showing(...images)}`;
/** The same note after somebody corrected it. */
export const corrected = (note: string): string =>
	note.replace("night train", "sleeper");

export interface Given {
	path?: string;
	role?: AccessRole;
	subject?: string;
}

export interface Asked {
	path: string;
	credential: string;
}

export class SharedPictures {
	readonly served: ServedVault;

	private constructor(served: ServedVault) {
		this.served = served;
	}

	static async start(
		collab: CollabOptions | false = false,
	): Promise<SharedPictures> {
		const served = await ServedVault.start(collab);
		await served.commitWithGit({
			[LOGO]: PIXELS,
			[SALARY]: "the salaries",
			[UNUSED]: "nobody uses this",
		});
		await served.write({ path: NOTE, content: trip(LOGO) });
		const content = `${SALARIES}\n${showing(SALARY)}`;
		await served.write({ path: PRIVATE_NOTE, content });
		return new SharedPictures(served);
	}

	stop(): Promise<void> {
		return this.served.stop();
	}

	/** What somebody who was given a note as it is now comes with. */
	async guest({
		path = NOTE,
		role = "editor",
		subject = "guest-1",
	}: Given = {}): Promise<string> {
		const at = await this.served.head();
		const author = { name: "Gina", email: "gina@example.com" };
		const grants = [{ scope: path, role }];
		return datedTicket({ subject, grants, at, author });
	}

	/** What a visitor of the note's public link comes with. */
	visitor(given: Given = {}): Promise<string> {
		const subject = `${ACCESS_LINK_SUBJECT_PREFIX}l_abc123`;
		return this.guest({ role: "viewer", ...given, subject });
	}

	/** A note as somebody writes it, the owner unless it is said who. */
	async write(
		content: string,
		{ path = NOTE, credential = TOKEN }: Partial<Asked> = {},
	): Promise<void> {
		const status = await this.served.write({ path, content, credential });
		if (status >= 300) throw new Error(`${path} was not written: ${status}`);
	}

	picture({ path, credential }: Asked): Promise<Response> {
		const address = `/v1/files/${encodeURI(path)}`;
		return this.served.call({ path: address, credential });
	}

	/** The status the image is answered with. */
	async status(asked: Asked): Promise<number> {
		const response = await this.picture(asked);
		await response.arrayBuffer();
		return response.status;
	}
}
