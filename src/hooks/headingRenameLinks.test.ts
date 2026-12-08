import { afterEach, describe, expect, it, vi } from "vitest";
import { makeEntry } from "../test-utils/noteListTestUtils";
import {
	applyHeadingRename,
	type HeadingRenameVault,
	headingRenameFromSave,
	notifyNoteContentSaved,
	outgoingLinksPatch,
	resetHeadingRenameStateForTests,
	subscribeNoteSaves,
	takeSettledHeadingRename,
} from "./headingRenameLinks";

const plan = makeEntry({
	path: "/vault/docs/plan.md",
	filename: "plan.md",
	title: "Project Plan",
});
const index = makeEntry({
	path: "/vault/index.md",
	filename: "index.md",
	title: "Index",
	outgoingLinks: ["Project Plan#Setup", "docs/plan#setup|the setup"],
});
const other = makeEntry({
	path: "/vault/other.md",
	filename: "other.md",
	title: "Other",
	outgoingLinks: ["Index#Setup"],
});

function makeVault(files: Record<string, string>): HeadingRenameVault & {
	files: Record<string, string>;
} {
	return {
		files,
		entries: [plan, index, other],
		readNote: vi.fn(async (entry: { path: string }) => files[entry.path] ?? ""),
		writeNote: vi.fn(async (entry: { path: string }, content: string) => {
			files[entry.path] = content;
		}),
		onNoteRewritten: vi.fn(),
	};
}

describe("headingRenameFromSave", () => {
	it("finds a heading renamed by a save", () => {
		expect(
			headingRenameFromSave({
				path: plan.path,
				previousContent: "# Plan\n## Setup\n",
				content: "# Plan\n## Installation\n",
			}),
		).toEqual({ path: plan.path, from: "Setup", to: "Installation" });
	});

	it("ignores saves without a known previous version or heading change", () => {
		expect(
			headingRenameFromSave({
				path: plan.path,
				previousContent: null,
				content: "## A",
			}),
		).toBeNull();
		expect(
			headingRenameFromSave({
				path: plan.path,
				previousContent: "## A\ntext",
				content: "## A\nmore text",
			}),
		).toBeNull();
	});
});

describe("settled heading renames", () => {
	afterEach(() => resetHeadingRenameStateForTests());

	function save(previousContent: string | null, content: string) {
		notifyNoteContentSaved({ path: plan.path, previousContent, content });
	}

	it("ignores partly typed headings and uses the final text", () => {
		save("## Setup\n", "## De\n");
		save("## De\n", "## Dep\n");
		save("## Dep\n", "## Deploy\n");

		expect(takeSettledHeadingRename(plan.path)).toEqual({
			path: plan.path,
			from: "Setup",
			to: "Deploy",
		});
	});

	it("follows a heading that was cleared and retyped between saves", () => {
		save("## Setup\n## Notes\n", "## \n## Notes\n");
		save("## \n## Notes\n", "## S\n## Notes\n");
		save("## S\n## Notes\n", "## Install\n## Notes\n");

		expect(takeSettledHeadingRename(plan.path)).toEqual({
			path: plan.path,
			from: "Setup",
			to: "Install",
		});
	});

	it("is not fooled by leftover text that matches another heading", () => {
		save("## Setup\n## Notes\n", "## Notes\n## Notes\n");
		save("## Notes\n## Notes\n", "## Install\n## Notes\n");

		expect(takeSettledHeadingRename(plan.path)?.to).toBe("Install");
	});

	it("reports a rename once, then starts from the settled content", () => {
		save("## Setup\n", "## Install\n");
		takeSettledHeadingRename(plan.path);

		expect(takeSettledHeadingRename(plan.path)).toBeNull();
		save("## Install\n", "## Install\ntext\n");
		expect(takeSettledHeadingRename(plan.path)).toBeNull();
	});

	it("tells subscribers which note was saved", () => {
		const listener = vi.fn();
		const unsubscribe = subscribeNoteSaves(listener);

		save("## Setup\n", "## Install\n");
		unsubscribe();

		expect(listener).toHaveBeenCalledWith(plan.path);
	});
});

describe("applyHeadingRename", () => {
	it("rewrites links to the renamed heading in other notes only", async () => {
		const vault = makeVault({
			[index.path]:
				"See [[Project Plan#Setup]] and [[docs/plan#setup|the setup]].\n",
			[other.path]: "See [[Index#Setup]].\n",
		});

		const updated = await applyHeadingRename(vault, {
			path: plan.path,
			from: "Setup",
			to: "Installation",
		});

		expect(updated).toBe(1);
		expect(vault.files[index.path]).toBe(
			"See [[Project Plan#Installation]] and [[docs/plan#Installation|the setup]].\n",
		);
		expect(vault.files[other.path]).toBe("See [[Index#Setup]].\n");
		expect(vault.readNote).toHaveBeenCalledTimes(1);
		expect(vault.onNoteRewritten).toHaveBeenCalledWith(
			index,
			vault.files[index.path],
		);
	});

	it("keeps going when one note cannot be rewritten", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const vault = makeVault({});
		vault.readNote = vi.fn(async () => {
			throw new Error("gone");
		});

		await expect(
			applyHeadingRename(vault, { path: plan.path, from: "Setup", to: "X" }),
		).resolves.toBe(0);
		warn.mockRestore();
	});
});

describe("outgoingLinksPatch", () => {
	it("lists the links of the rewritten note", () => {
		expect(outgoingLinksPatch("[[Plan#Install]]")).toEqual({
			outgoingLinks: ["Plan#Install"],
		});
	});
});
