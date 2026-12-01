import { describe, expect, it } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import { inboxCountForScope, noteListEntriesForScope, pulsePathsForScope } from "./pinnedViewScope";

describe("pinned view scope helpers", () => {
	it("keeps Neighborhood on the complete workspace and scopes Pulse paths", () => {
		const allEntries = MOCK_ENTRIES.slice(0, 2);
		const scopedEntries = allEntries.slice(0, 1);
		expect(noteListEntriesForScope({ kind: "entity", entry: scopedEntries[0] }, allEntries, scopedEntries, true)).toEqual(allEntries);
		expect(pulsePathsForScope(scopedEntries, true)).toEqual([scopedEntries[0].path]);
		expect(pulsePathsForScope(scopedEntries, false)).toBeUndefined();
	});

	it("uses only matching inbox entries when pinned", () => {
		expect(inboxCountForScope(12, [], "all", true)).toBe(0);
		expect(inboxCountForScope(12, [], "all", false)).toBe(12);
	});
});
