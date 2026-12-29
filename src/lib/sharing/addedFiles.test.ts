import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	canAddFiles,
	type FilesRefused,
	isRefusedPaste,
	refusesFiles,
} from "./addedFiles";
import { resetVaultAccessForTests, type VaultAccessState } from "./vaultAccess";

const trackEvent = vi.hoisted(() => vi.fn());
vi.mock("../telemetry", () => ({ trackEvent }));

/** What somebody was given: the whole vault (`*`) or a note. */
function given(...grants: [scope: string, role: "viewer" | "editor"][]) {
	const access = {
		subject: "u_ben",
		grants: grants.map(([scope, role]) => ({ scope, role })),
	};
	return { kind: "shared", access } satisfies VaultAccessState;
}

const GUEST = given(["trip.md", "editor"]);
const MEMBER = given(["*", "editor"]);

const PHOTO = new File(["png"], "photo.png", { type: "image/png" });

/** A clipboard or a drag, with the files and texts it holds. */
function transfer(files: File[], texts: Record<string, string> = {}) {
	const getData = (type: string) => new Map(Object.entries(texts)).get(type);
	return {
		files,
		getData: (type: string) => getData(type) ?? "",
	} as unknown as DataTransfer;
}

let refused: FilesRefused[];
const onRefused = (reason: FilesRefused) => refused.push(reason);

beforeEach(() => {
	refused = [];
	trackEvent.mockClear();
	resetVaultAccessForTests(GUEST);
});

afterEach(() => resetVaultAccessForTests());

describe("who adds files to a vault", () => {
	it.each<[string, VaultAccessState]>([
		["the owner", { kind: "owner" }],
		["a member who may edit", MEMBER],
		[
			"a member who has a note as well",
			given(["*", "editor"], ["a.md", "viewer"]),
		],
	])("lets %s", (_who, access) => {
		resetVaultAccessForTests(access);

		expect(canAddFiles()).toBe(true);
		expect(refusesFiles({ source: "drop", onRefused })).toBe(false);
		expect(refused).toEqual([]);
		expect(trackEvent).not.toHaveBeenCalled();
	});

	it.each<[string, VaultAccessState]>([
		["a guest who may edit a note", GUEST],
		["a guest who may only view it", given(["trip.md", "viewer"])],
		[
			"someone who may view the vault and edit a note",
			given(["*", "viewer"], ["trip.md", "editor"]),
		],
	])("tells %s that it isn't possible", (_who, access) => {
		resetVaultAccessForTests(access);

		expect(canAddFiles()).toBe(false);
		expect(refusesFiles({ source: "drop", onRefused })).toBe(true);
		expect(refused).toEqual([{ kind: "files-refused" }]);
	});

	it.each(["locked", "checking", "revoked"] as const)(
		"leaves a vault that is %s to what is said about that",
		(kind) => {
			resetVaultAccessForTests({ kind });

			expect(refusesFiles({ source: "drop", onRefused })).toBe(false);
		},
	);

	it("counts where it was tried, and nothing about the file", () => {
		refusesFiles({ source: "picker" });

		expect(trackEvent.mock.calls).toEqual([
			["web_shared_note_file_refused", { source: "picker" }],
		]);
	});
});

describe("what a guest pastes", () => {
	const imageHtml = '<img src="https://pictures.example/cat.png">';

	it("refuses a picture that comes alone", () => {
		expect(isRefusedPaste(transfer([PHOTO]), onRefused)).toBe(true);
		expect(refused).toHaveLength(1);
	});

	it("refuses a picture that was copied from a page", () => {
		const copied = transfer([PHOTO], { "text/html": imageHtml });

		expect(isRefusedPaste(copied, onRefused)).toBe(true);
		expect(refused).toHaveLength(1);
	});

	it("takes text with pictures of the web, and says that they aren't added", () => {
		const copied = transfer([], {
			"text/html": `<p>A cat</p>${imageHtml}`,
			"text/plain": "A cat",
		});

		expect(isRefusedPaste(copied, onRefused)).toBe(false);
		expect(refused).toHaveLength(1);
	});

	it.each<[string, DataTransfer | null]>([
		["text", transfer([], { "text/plain": "A cat" })],
		[
			"text that brings its picture along",
			transfer([PHOTO], { "text/plain": "A cat" }),
		],
		["nothing", null],
	])("says nothing about %s", (_what, clipboard) => {
		expect(isRefusedPaste(clipboard, onRefused)).toBe(false);
		expect(refused).toEqual([]);
	});

	it("lets a member paste a picture", () => {
		resetVaultAccessForTests(MEMBER);

		expect(isRefusedPaste(transfer([PHOTO]), onRefused)).toBe(false);
		expect(refused).toEqual([]);
	});
});
