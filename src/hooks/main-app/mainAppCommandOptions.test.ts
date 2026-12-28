import { describe, expect, it, vi } from "vitest";
import { mainAppCommandOptions } from "./mainAppCommandOptions";
import type { MainAppEditorState } from "./useMainAppEditorState";

function windowWith(state: object): MainAppEditorState {
	return {
		notes: {
			activeTabPath: "plan.md",
			activeTabPathRef: { current: "plan.md" },
		},
		dialogs: {},
		entryActions: {},
		commitFlow: {},
		gitSetup: {},
		conflictFlow: {},
		sidebarSync: {},
		appSave: {},
		deleteActions: {},
		viewOrdering: {},
		zoom: {},
		folderActions: {},
		fileActions: {},
		vaultSwitcher: { allVaults: [] },
		mcpSetupDialog: {},
		platformCapabilities: {},
		noteRetargetingUi: {},
		deepLinks: {},
		...state,
	} as unknown as MainAppEditorState;
}

describe("the commands of the main window", () => {
	it("are about the open note", () => {
		const options = mainAppCommandOptions(windowWith({}), false);
		expect(options.activeTabPath).toBe("plan.md");
		expect(options.activeTabPathRef.current).toBe("plan.md");
	});

	it("leave the open note alone while a deleted one stands before it (TOL-642)", () => {
		const options = mainAppCommandOptions(windowWith({}), true);
		expect(options.activeTabPath).toBeNull();
		expect(options.activeTabPathRef.current).toBeNull();
	});

	it("bring a deleted note back only where there is a way to", () => {
		const restoreDeletedNoteCommand = vi.fn();
		expect(
			mainAppCommandOptions(windowWith({ restoreDeletedNoteCommand }), false)
				.canRestoreDeletedNote,
		).toBe(true);
		expect(
			mainAppCommandOptions(windowWith({}), false).canRestoreDeletedNote,
		).toBe(false);
	});
});
