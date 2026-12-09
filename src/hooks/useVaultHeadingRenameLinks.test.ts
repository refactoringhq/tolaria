import { describe, expect, it, vi } from "vitest";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { readLinkingNote } from "./useVaultHeadingRenameLinks";

const backends = vi.hoisted(() => [] as (string | undefined)[]);

vi.mock("../lib/vaultBackend", () => ({
	createVaultBackend: (vaultPath?: string) => {
		backends.push(vaultPath);
		return { files: { read: async () => ({ content: "linked" }) } };
	},
}));

describe("readLinkingNote", () => {
	it("reads a linking note through its own workspace", async () => {
		const entry = makeEntry({
			path: "/team/notes/index.md",
			workspace: {
				id: "team",
				label: "Team",
				alias: "team",
				path: "/team",
				shortLabel: "TE",
				color: null,
				icon: null,
				mounted: true,
				available: true,
				defaultForNewNotes: false,
			},
		});

		expect(await readLinkingNote(entry)).toBe("linked");
		expect(backends).toEqual(["/team"]);
	});
});
