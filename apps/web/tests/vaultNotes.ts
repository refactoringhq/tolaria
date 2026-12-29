import {
	type APIRequestContext,
	expect,
	type Page,
	type TestInfo,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import type { PictureFile } from "./vaultPictures";

/**
 * Notes of a test's own on the vault server of the run, so the other specs' notes and the other
 * layouts are untouched. `deleteAll` takes them away again, even after a timeout.
 */

const AUTH = { authorization: `Bearer ${COLLAB_TOKEN}` };
/** The line below the title of every such note. */
export const LINE = "A line to share.";

export interface VaultNote {
	path: string;
	title: string;
}

function fileUrl({ path }: VaultNote): string {
	return `${REMOTE_URL}/v1/files/${path}`;
}

export async function noteContent(
	request: APIRequestContext,
	note: VaultNote,
): Promise<string> {
	const response = await request.get(fileUrl(note), { headers: AUTH });
	expect(response.status()).toBe(200);
	return response.text();
}

/** Changes the text of a note with the vault's own token, as its owner does on the desktop. */
export async function rewriteNote(
	request: APIRequestContext,
	note: VaultNote,
	change: (text: string) => string,
): Promise<void> {
	const read = await request.get(fileUrl(note), { headers: AUTH });
	const written = await request.put(fileUrl(note), {
		headers: { ...AUTH, "if-match": read.headers().etag ?? "" },
		data: change(await read.text()),
	});
	expect(written.status(), `writing ${note.path}`).toBe(200);
}

/** Whether the vault server has the note; a deleted one is gone there, too. */
export async function noteExists(
	request: APIRequestContext,
	note: VaultNote,
): Promise<boolean> {
	const response = await request.get(fileUrl(note), { headers: AUTH });
	return response.status() === 200;
}

/** Who the newest checkpoint of the note names: the co-author of the change, else the committer. */
export async function latestAuthor(
	request: APIRequestContext,
	{ path }: VaultNote,
): Promise<string> {
	const response = await request.get(`${REMOTE_URL}/v1/history/${path}`, {
		headers: AUTH,
	});
	const body = (await response.json()) as {
		checkpoints?: { author: string }[];
	};
	return body.checkpoints?.at(0)?.author ?? "";
}

/** Writes a note, or another file, where there is none. */
async function putNew(
	request: APIRequestContext,
	note: VaultNote,
	data: string | Buffer,
): Promise<void> {
	const response = await request.put(fileUrl(note), {
		headers: { ...AUTH, "if-none-match": "*" },
		data,
	});
	expect(response.status(), `writing ${note.path}`).toBe(201);
}

async function deleteNote(
	request: APIRequestContext,
	note: VaultNote,
): Promise<void> {
	const read = await request.get(fileUrl(note), { headers: AUTH });
	expect(read.status(), `reading ${note.path} to delete it`).toBe(200);
	const deleted = await request.delete(fileUrl(note), {
		headers: { ...AUTH, "if-match": read.headers().etag ?? "" },
	});
	expect(deleted.status(), `deleting ${note.path}`).toBe(200);
}

export class VaultNotes {
	private readonly created: VaultNote[] = [];

	/** In a folder of the vault, or at its top with an empty one. */
	async create(
		request: APIRequestContext,
		testInfo: TestInfo,
		name: string,
		folder = "sharing",
	): Promise<VaultNote> {
		const slug = `${testInfo.project.name}-${name}-${Date.now()}`.replace(
			/[^a-z0-9-]/giu,
			"-",
		);
		const path = folder ? `${folder}/${slug}.md` : `${slug}.md`;
		const note = { path, title: `Shared ${slug}` };
		const text = `---\ntype: Note\n---\n# ${note.title}\n\n${LINE}\n`;
		await putNew(request, note, text);
		this.created.push(note);
		return note;
	}

	/** Puts a file with exactly this content into the vault, such as a saved view. */
	async addFile(
		request: APIRequestContext,
		path: string,
		data: string | Buffer,
	): Promise<void> {
		const file = { path, title: path };
		await putNew(request, file, data);
		this.created.push(file);
	}

	/** Puts a picture into the vault. Resolves with its address in a note. */
	async addPicture(
		request: APIRequestContext,
		testInfo: TestInfo,
		{ name, data }: PictureFile,
	): Promise<string> {
		const path = `attachments/${testInfo.project.name}-${Date.now()}-${name}`;
		await this.addFile(request, path, data);
		return path;
	}

	/** Another note where a deleted one was. Resolves with its text. */
	async takePlaceOf(
		request: APIRequestContext,
		note: VaultNote,
	): Promise<string> {
		const text = "# A newer note\n\nIt has this place now.\n";
		await putNew(request, note, text);
		if (!this.created.includes(note)) this.created.push(note);
		return text;
	}

	/** The copy the server keeps of a note whose place is taken. */
	async copyOf(
		request: APIRequestContext,
		{ path, title }: VaultNote,
	): Promise<VaultNote> {
		const response = await request.get(`${REMOTE_URL}/v1/files`, {
			headers: AUTH,
		});
		const { files } = (await response.json()) as { files: { path: string }[] };
		const start = path.replace(/\.md$/u, " (conflict ");
		const copy = files.find((file) => file.path.startsWith(start));
		expect(copy, `a copy of ${path}`).toBeDefined();
		const note = { path: copy?.path ?? "", title };
		this.created.push(note);
		return note;
	}

	/** Renames or moves one with the vault's own token, as its owner does. */
	rename(
		request: APIRequestContext,
		note: VaultNote,
		to: string,
	): Promise<VaultNote> {
		return this.move(request, note, { route: "rename", from: note.path, to });
	}

	/** Renames the folder it is in. */
	renameFolder(
		request: APIRequestContext,
		note: VaultNote,
		to: string,
	): Promise<VaultNote> {
		const from = note.path.slice(0, note.path.lastIndexOf("/"));
		return this.move(request, note, { route: "folders/rename", from, to });
	}

	private async move(
		request: APIRequestContext,
		note: VaultNote,
		{ route, from, to }: { route: string; from: string; to: string },
	): Promise<VaultNote> {
		const response = await request.post(`${REMOTE_URL}/v1/${route}`, {
			headers: AUTH,
			data: { from, to },
		});
		expect(response.status(), `renaming ${from}`).toBe(200);
		return this.changed(note, { path: note.path.replace(from, to) });
	}

	/** The test renamed or restored one in the app: `deleteAll` finds it as it is now. */
	changed(note: VaultNote, change: Partial<VaultNote> = {}): VaultNote {
		const now = { ...note, ...change };
		const others = this.created.splice(0).filter((other) => other !== note);
		this.created.push(...others, now);
		return now;
	}

	/** Deletes one with the vault's own token, as its owner does. */
	async delete(request: APIRequestContext, note: VaultNote): Promise<void> {
		await deleteNote(request, note);
		this.created.splice(this.created.indexOf(note), 1);
	}

	/** Deletes so many at once, with the folder they were in. The first one is listed first. */
	async deleteMany(
		request: APIRequestContext,
		testInfo: TestInfo,
		count: number,
	): Promise<VaultNote[]> {
		const folder = `${testInfo.project.name}-many`;
		const many: VaultNote[] = [];
		while (many.length < count) {
			const name = `many-${String(many.length + 1).padStart(3, "0")}`;
			many.push(await this.create(request, testInfo, name, folder));
		}
		await this.deleteFolder(request, folder);
		return many;
	}

	/** Deletes a folder with everything in it, also what the app put there. */
	async deleteFolder(
		request: APIRequestContext,
		folder: string,
	): Promise<void> {
		const response = await request.post(`${REMOTE_URL}/v1/folders/delete`, {
			headers: AUTH,
			data: { path: folder },
		});
		expect(response.status(), `deleting ${folder}`).toBe(200);
		const others = this.created
			.splice(0)
			.filter(({ path }) => !path.startsWith(`${folder}/`));
		this.created.push(...others);
	}

	/** Without those a test has deleted in the app. */
	async deleteAll(request: APIRequestContext): Promise<void> {
		for (const note of this.created.splice(0))
			if (await noteExists(request, note)) await deleteNote(request, note);
	}
}

export async function shot(
	page: Page,
	testInfo: TestInfo,
	name: string,
): Promise<void> {
	await testInfo.attach(name, {
		body: await page.screenshot({ animations: "disabled" }),
		contentType: "image/png",
	});
}
