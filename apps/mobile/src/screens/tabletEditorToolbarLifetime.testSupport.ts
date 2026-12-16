import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { workspaceScenarioForId } from "../fixtures/workspaceFixtures";
import type { MobileEditorCommands } from "../workspace/mobileEditorCommands";
import {
	createWorkspaceSyncEditors,
	WorkspaceSnapshotRevisionContext,
	WorkspaceSyncEditorsContext,
} from "../workspace/workspaceSyncEditors";
import { PhoneEditorScreen } from "./PhoneWorkspaceEditorScreen";
import { phoneWorkspaceEditorOptions } from "./phoneWorkspaceEditorOptions";
import { TabletEditorPanel } from "./TabletEditorPanel";

export const harnessRoot: { current?: ReturnType<typeof createRoot> } = {};

export function createHarness() {
	const host = document.createElement("div");
	harnessRoot.current = createRoot(host);
	const fixture = createHarnessFixture();
	return {
		host,
		...fixture,
		...createHarnessActions(host, fixture),
	};
}

function createHarnessFixture() {
	const notes = workspaceScenarioForId("default")
		.notes.slice(0, 2)
		.map((note, index) =>
			index === 0
				? { ...note, rawContent: "# Cached note", editorBlocks: [] }
				: note,
		);
	const editors = createWorkspaceSyncEditors();
	const diskBytes = new Map(
		notes.map((note) => [note.id, note.rawContent ?? ""]),
	);
	const onUpdateContent = vi.fn((noteId: string, content: string) => {
		diskBytes.set(noteId, content);
	});
	return {
		notes,
		editors,
		diskBytes,
		onUpdateContent,
		publishDiskRead: (index: number, content: string) => {
			diskBytes.set(notes[index].id, content);
			notes[index] = { ...notes[index], rawContent: content };
		},
	};
}

function createHarnessActions(
	host: HTMLDivElement,
	fixture: ReturnType<typeof createHarnessFixture>,
) {
	const { editors, notes, onUpdateContent } = fixture;
	return {
		button: (testID: string) => {
			const button = host.querySelector<HTMLButtonElement>(
				`[data-testid="${testID}"]`,
			);
			if (!button) throw new Error(`Missing ${testID}`);
			return button;
		},
		select: (
			index: number,
			revision = 0,
			noteRead?: { status: "loading"; retry: () => void },
		) =>
			act(async () => {
				harnessRoot.current?.render(
					createElement(
						WorkspaceSnapshotRevisionContext.Provider,
						{ value: revision },
						createElement(
							WorkspaceSyncEditorsContext.Provider,
							{ value: editors },
							createElement(TabletEditorPanel, {
								blocks: [],
								bullets: [],
								compact: false,
								notes,
								note: notes[index],
								noteRead,
								onUpdateContent,
								onToggleFavorite: vi.fn(),
								onOpenMoreActions: vi.fn(),
								onNavigateWikilink: vi.fn(),
								renameFilename: {
									value: "renamed.md",
									notes,
									onChange: vi.fn(),
									onSubmit: vi.fn(),
								},
							}),
						),
					),
				);
			}),
	};
}

function createEditorCommandProbe() {
	let registered: MobileEditorCommands[] = [];
	return {
		commands: () => registered.at(-1) ?? {},
		register: (commands: MobileEditorCommands) => {
			registered = [...registered, commands];
			return () => {
				registered = registered.filter((entry) => entry !== commands);
			};
		},
	};
}

function createPhoneController(harness: ReturnType<typeof createHarness>) {
	return {
		editorBlocks: [],
		editorBullets: [],
		onOpenMoreActions: vi.fn(),
		onSelectNote: vi.fn(),
		onToggleFavorite: vi.fn(),
		onUpdateNoteContent: harness.onUpdateContent,
		readOnlyForm: { filenameStem: "note" },
		selectedNote: harness.notes[0],
		selectedNoteRead: { status: "ready" },
		snapshot: { typeDefinitions: null },
		vaultRootUri: "file:///fixture-vault",
	};
}

export function createPhoneHarness() {
	const harness = createHarness();
	const commandProbe = createEditorCommandProbe();
	const controller = createPhoneController(harness);
	const navigation = {
		onRawEditorActiveChange: vi.fn(),
		openList: vi.fn(),
		openProperties: vi.fn(),
	};
	const screenProps = () => ({
		controller: controller as never,
		editorBack: {
			alwaysVisible: false,
			back: vi.fn(),
			historyLength: 0,
			navigate: vi.fn(),
		},
		openEditor: vi.fn(),
		openSourceEditor: vi.fn(),
		openCommandPalette: vi.fn(),
		openSidebar: vi.fn(),
		...navigation,
		options: phoneWorkspaceEditorOptions({}),
		onRegisterEditorCommands: commandProbe.register,
		phoneLayoutProbe: () => ({}),
		phoneState: "editor" as const,
		sourceModeRequest: 0,
		suggestionNotes: harness.notes,
		tableOfContentsTarget: null,
	});
	return {
		...harness,
		...navigation,
		commands: commandProbe.commands,
		controller,
		renderPhoneNote: (index: number) =>
			act(async () => {
				controller.selectedNote = harness.notes[index];
				harnessRoot.current?.render(
					createElement(
						WorkspaceSnapshotRevisionContext.Provider,
						{ value: 0 },
						createElement(
							WorkspaceSyncEditorsContext.Provider,
							{ value: harness.editors },
							createElement(PhoneEditorScreen, screenProps()),
						),
					),
				);
			}),
	};
}
