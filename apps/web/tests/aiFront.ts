import type { Page, Route } from "@playwright/test";

/**
 * A stand-in for the hosted front's AI API in ai-chat.spec.ts (TOL-423, docs/web/ai-chat-api.md).
 * The real one (the Worker of tolaria-cloud) keeps one model key per account and calls the
 * model; this one keeps the key in memory and answers like a model that can only read what the
 * request carries: it finds the facts in the notes of the context and names each note it used
 * as a wikilink, so an answer that uses both notes proves both reached the front.
 */

export const VALID_KEY = "sk-e2e-valid-key-0001";

interface SavedModel {
	provider: string;
	modelId: string;
	apiKey: string;
}

interface ContextNote {
	title: string;
	body: string;
}

/** The chat's title request, which the shell sends through the same model after an answer. */
const TITLE_REQUEST = "Create a short title for this chat.";
const JSON_BLOCK = /```json\n([\s\S]*?)\n```/gu;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function asNote(value: unknown): ContextNote | null {
	if (!isRecord(value)) return null;
	const { title, body } = value;
	return typeof title === "string" && typeof body === "string"
		? { title, body }
		: null;
}

/** The notes whose bodies the request carries: the active note and the referenced ones. */
function notesOf(text: string): ContextNote[] {
	const notes: ContextNote[] = [];
	for (const [, json] of text.matchAll(JSON_BLOCK)) {
		const parsed = JSON.parse(json) as unknown;
		const candidates = Array.isArray(parsed)
			? parsed
			: [isRecord(parsed) ? parsed.activeNote : null];
		for (const candidate of candidates) {
			const note = asNote(candidate);
			if (note) notes.push(note);
		}
	}
	return notes;
}

function findFact(notes: ContextNote[], pattern: RegExp) {
	for (const note of notes) {
		const match = pattern.exec(note.body);
		if (match) return { value: match[1], title: note.title };
	}
	return null;
}

/** The answer a grounded model gives about the launch: from the notes, or none. */
export function groundedAnswer(system: string, message: string): string {
	const notes = notesOf(`${system}\n${message}`);
	const date = findFact(notes, /launches on ([^,.]+)/u);
	const owner = findFact(notes, /([A-Z][a-z]+ [A-Z][a-z]+) owns the/u);
	if (!date || !owner) return "Your notes don't say who owns the launch or when it is.";
	return `The launch is on ${date.value}, according to [[${date.title}]]. ${owner.value} owns it, according to [[${owner.title}]].`;
}

function sse(events: object[]): string {
	return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

function hint(key: string): string {
	return key.slice(-4);
}

export class AiFront {
	private saved: SavedModel | null = null;
	/** The chat requests the page made, so a test can tell a refused turn from a sent one. */
	chatRequests = 0;

	async install(page: Page): Promise<void> {
		await page.route("**/api/ai/model", (route) => this.model(route));
		await page.route("**/api/ai/chat", (route) => this.chat(route));
	}

	private model(route: Route): Promise<void> {
		const request = route.request();
		if (request.method() === "PUT") {
			const body = request.postDataJSON() as SavedModel;
			this.saved = body;
			return route.fulfill({ json: { model: this.view() } });
		}
		if (request.method() === "DELETE") {
			this.saved = null;
			return route.fulfill({ status: 204 });
		}
		return route.fulfill({ json: { model: this.view() } });
	}

	private view() {
		if (!this.saved) return null;
		const { provider, modelId, apiKey } = this.saved;
		return { provider, modelId, keyHint: hint(apiKey) };
	}

	private chat(route: Route): Promise<void> {
		this.chatRequests += 1;
		if (!this.saved)
			return route.fulfill({
				status: 409,
				json: { error: { code: "no_key", message: "no_key" } },
			});
		const headers = { "content-type": "text/event-stream" };
		if (this.saved.apiKey !== VALID_KEY)
			return route.fulfill({
				headers,
				body: sse([{ kind: "Error", code: "invalid_key" }]),
			});
		const { system, message } = route.request().postDataJSON() as {
			system: string | null;
			message: string;
		};
		const answer = message.startsWith(TITLE_REQUEST)
			? "Launch owner and date"
			: groundedAnswer(system ?? "", message);
		const words = answer.split(/(?<= )/u);
		return route.fulfill({
			headers,
			body: sse([
				...words.map((text) => ({ kind: "TextDelta", text })),
				{ kind: "Done" },
			]),
		});
	}
}
