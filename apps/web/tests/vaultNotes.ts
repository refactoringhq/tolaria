import {
	type APIRequestContext,
	expect,
	type Page,
	type TestInfo,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";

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

	async create(
		request: APIRequestContext,
		testInfo: TestInfo,
		name: string,
	): Promise<VaultNote> {
		const slug = `${testInfo.project.name}-${name}-${Date.now()}`.replace(
			/[^a-z0-9-]/giu,
			"-",
		);
		const note = { path: `sharing/${slug}.md`, title: `Shared ${slug}` };
		const response = await request.put(fileUrl(note), {
			headers: { ...AUTH, "if-none-match": "*" },
			data: `---\ntype: Note\n---\n# ${note.title}\n\n${LINE}\n`,
		});
		expect(response.status()).toBe(201);
		this.created.push(note);
		return note;
	}

	async deleteAll(request: APIRequestContext): Promise<void> {
		for (const note of this.created.splice(0)) await deleteNote(request, note);
	}
}

export async function shot(
	page: Page,
	testInfo: TestInfo,
	name: string,
): Promise<void> {
	await testInfo.attach(name, {
		body: await page.screenshot(),
		contentType: "image/png",
	});
}
