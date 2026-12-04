import { describe, expect, it } from "vitest";
import type { MainAppContext } from "../../hooks/main-app/useMainAppPublishedContext";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { mainAppListProps } from "./mainAppPaneProps";

const interviewType = makeEntry({
	path: "/vault/interview.md",
	title: "Interview",
	isA: "Type",
	icon: "microphone",
});
const interviewNote = makeEntry({
	path: "/vault/interview-with-maria-gutierrez.md",
	title: "Interview with Maria Gutierrez",
	isA: "Interview",
});

function pinnedViewContext(): MainAppContext {
	const scopedEntries = [interviewNote];
	return {
		visibleEntries: [interviewType, interviewNote],
		noteListEntries: scopedEntries,
		pinnedSavedView: { scopedEntries, pinnedView: { filename: "podcast.yml" } },
		gitSurfaces: {},
		notes: {},
		bulkActions: {},
		deleteActions: {},
		vault: {},
		appSave: {},
		entryActions: {},
		fileActions: {},
		noteGitUrls: {},
	} as unknown as MainAppContext;
}

describe("mainAppListProps (TOL-517)", () => {
	it("keeps vault-wide type definitions when a pinned view scopes the note list", () => {
		const { notes } = mainAppListProps(pinnedViewContext());

		expect(notes.entries).toEqual([interviewNote]);
		expect(notes.typeEntries).toContain(interviewType);
	});
});
