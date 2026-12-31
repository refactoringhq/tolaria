import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Y from "yjs";
import { DOC_META, DOC_META_MAP } from "../../packages/protocol/src/index";
import { registerLiveNoteDocument } from "./liveNoteDocuments";
import { liveNote } from "./liveNoteDocuments.testUtils";
import { lastEditOf } from "./liveNoteEdits";

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const PLAN = "projects/plan.md";
const unregisters: (() => void)[] = [];

function openNote(path = PLAN) {
	const note = liveNote(path);
	unregisters.push(registerLiveNoteDocument(note));
	return note;
}

function serverWrote(
	{ doc, provider }: ReturnType<typeof liveNote>,
	revision: string,
) {
	doc.transact(() => {
		doc.getMap(DOC_META_MAP).set(DOC_META.baseRevision, revision);
	}, provider);
}

function type(doc: Y.Doc, words: string) {
	doc.getText("words").insert(0, words);
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});

afterEach(() => {
	for (const unregister of unregisters.splice(0)) unregister();
	vi.useRealTimers();
});

describe("the last words typed into an open note", () => {
	it("are remembered with the file they were typed over", () => {
		const note = openNote();
		serverWrote(note, "rev-1");
		expect(lastEditOf(PLAN)).toBeNull();

		type(note.doc, "Hello");

		expect(lastEditOf(PLAN)).toEqual({ at: NOW, revision: "rev-1" });
		expect(lastEditOf("projects/other.md")).toBeNull();
	});

	it("aren't those of somebody else", () => {
		const note = openNote("projects/shared.md");
		note.doc.transact(() => type(note.doc, "Hello"), note.provider);
		expect(lastEditOf("projects/shared.md")).toBeNull();
	});

	it("stay known when the note is renamed or left", () => {
		const note = openNote();
		serverWrote(note, "rev-1");
		type(note.doc, "Hello");
		note.path = "projects/roadmap.md";
		unregisters.splice(0).forEach((unregister) => {
			unregister();
		});
		type(note.doc, "no longer watched");
		expect(lastEditOf("projects/roadmap.md")?.at).toBe(NOW);
		expect(lastEditOf(PLAN)).toBeNull();
	});
});
