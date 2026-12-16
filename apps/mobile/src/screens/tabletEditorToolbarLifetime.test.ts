// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { workspaceScenarioForId } from "../fixtures/workspaceFixtures";
import type { MobileEditorCommands } from "../workspace/mobileEditorCommands";
import type { MobileNote } from "../workspace/mobileWorkspaceModel";
import {
	createWorkspaceSyncEditors,
	WorkspaceSnapshotRevisionContext,
	WorkspaceSyncEditorsContext,
} from "../workspace/workspaceSyncEditors";
import { PhoneEditorScreen } from "./PhoneWorkspaceEditorScreen";
import { phoneWorkspaceEditorOptions } from "./phoneWorkspaceEditorOptions";
import { TabletEditorPanel } from "./TabletEditorPanel";

const nativeAlert = vi.hoisted(() => ({ alert: vi.fn() }));

type SurfaceProps = { children?: ReactNode; testID?: string };
function Surface({ children, testID }: SurfaceProps) {
	return createElement("div", { "data-testid": testID }, children);
}
function Control({
	children,
	testID,
	onPress,
}: SurfaceProps & { onPress?: () => void }) {
	return createElement(
		"button",
		{ type: "button", onClick: onPress, "data-testid": testID },
		children,
	);
}
vi.mock("react-native", () => ({
	View: Surface,
	ScrollView: Surface,
	Alert: nativeAlert,
	StyleSheet: {
		create: (value: object) => value,
		flatten: (value: object) => value,
		hairlineWidth: 0.5,
	},
}));
vi.mock("../ui/theme/useMobileTheme", async () => {
	const { mobileMetrics } = await import("../ui/mobileMetrics");
	const { mobilePalettes } = await import("../ui/theme/mobilePalette");
	return {
		useMobileStyles: (factory: (colors: object, metrics: object) => object) =>
			factory(mobilePalettes.light, mobileMetrics[1.2]),
		useMobileColors: () => mobilePalettes.light,
		useMobileMetrics: () => mobileMetrics[1.2],
	};
});
vi.mock("phosphor-react-native", () => ({
	Check: () => null,
	X: () => null,
	Code: () => null,
	DotsThree: () => null,
	ListBullets: () => null,
	SidebarSimple: () => null,
	Star: () => null,
}));
vi.mock("../components/ui/button", () => ({ Button: Control }));
vi.mock("../components/ui/text", () => ({
	Text: ({
		children,
		accessibilityRole,
	}: {
		children?: ReactNode;
		accessibilityRole?: string;
	}) => createElement("span", { role: accessibilityRole }, children),
}));
vi.mock("../components/ui/input", () => ({
	Input: ({ testID }: SurfaceProps) =>
		createElement("input", { "data-testid": testID }),
}));
vi.mock("../analytics/useMobileAnalytics", () => ({
	useMobileAnalytics: () => ({ capture: vi.fn() }),
}));
vi.mock("../workspace/useMobileModalDismiss", () => ({
	useMobileModalDismiss: () => undefined,
}));
vi.mock("../components/workspace/MobileWorkspaceIcons", () => ({
	MobileNoteIcon: () => null,
	MobileTypeIcon: () =>
		createElement("span", { "data-testid": "editor-toolbar-type-icon" }),
}));
vi.mock("../ui/MobilePanel", () => ({
	MobilePanel: Surface,
	MobileToolbar: Surface,
	MobileToolbarSpacer: () => null,
	MobileToolbarTitle: ({ title, testID }: { title: string; testID?: string }) =>
		createElement("span", { "data-testid": testID }, title),
}));
vi.mock("../ui/MobileIconButton", () => ({ MobileIconButton: Control }));
vi.mock("../ui/MobileChip", () => ({ MobileChip: () => null }));
vi.mock("../qa/mobileLayoutProbe", () => ({
	probeProps: () => ({}),
	useMobileLayoutProbe: () => ({ probe: () => ({}), metrics: [] }),
}));
vi.mock("../workspace/mobileAttachmentImport", () => ({
	useMobileAttachmentImporter: () => vi.fn(),
}));
vi.mock("../workspace/mobileAttachmentOpen", () => ({
	useMobileAttachmentLinkOpener: () => vi.fn(),
}));
vi.mock("../components/workspace/MobileEditorBlocks", () => ({
	MobileEditorBlocks: () =>
		createElement("div", { "data-testid": "cached-read-only-content" }),
}));
vi.mock("../components/workspace/MobileTransientNotice.internal", () => ({
	MobileTransientNotice: ({ message }: { message: string | null }) =>
		message
			? createElement(
					"div",
					{ "data-testid": "mobile-transient-notice" },
					message,
				)
			: null,
}));
vi.mock("../components/workspace/MobileFilePreview", () => ({
	MobileFilePreview: () => null,
}));
vi.mock("../components/workspace/MobileWysiwygMarkdownEditor", () => ({
	MobileWysiwygMarkdownEditor: ({
		note,
		onNavigateWikilink,
	}: {
		note: MobileNote;
		onNavigateWikilink: (target: string) => void;
	}) => {
		return createElement(
			"div",
			{
				"data-rich-note": note.id,
				"data-note-content": note.rawContent,
			},
			createElement("button", {
				type: "button",
				"data-testid": "navigate-missing-wikilink",
				onClick: () => onNavigateWikilink("missing"),
			}),
		);
	},
}));
vi.mock("../components/workspace/MobileMarkdownSourceEditor", () => ({
	MobileMarkdownSourceEditor: ({ note }: { note: MobileNote }) =>
		createElement("div", {
			"data-source-note": note.id,
			"data-note-content": note.rawContent,
		}),
}));
vi.mock("./TabletEditorPanelChrome", async (importOriginal) => ({
	...(await importOriginal<typeof import("./TabletEditorPanelChrome")>()),
	EmptyEditorPanel: () => null,
	MobileFilePreviewFallback: () => null,
	MobileNoteReadFallback: ({ state }: { state: { status: string } }) =>
		createElement("div", {
			"data-testid": "note-read-fallback",
			"data-state": state.status,
		}),
	EditorModeFailure: ({ failed }: { failed: boolean }) =>
		failed ? createElement("div", { role: "alert" }) : null,
	MobileSpreadsheetFallback: () => null,
}));
vi.mock("./PhoneWorkspaceChrome", () => ({
	PhoneBackButton: () => null,
	PhoneTopBar: () => null,
}));

let root: ReturnType<typeof createRoot> | undefined;
beforeEach(() => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(async () => {
	await act(async () => root?.unmount());
	vi.unstubAllGlobals();
});

it("shows a nonblocking localized notice when a wikilink target cannot be resolved", async () => {
	const h = createHarness();
	await h.select(0);
	await act(async () =>
		h.host
			.querySelector<HTMLButtonElement>(
				'[data-testid="navigate-missing-wikilink"]',
			)
			?.click(),
	);
	expect(
		h.host.querySelector('[data-testid="mobile-transient-notice"]')
			?.textContent,
	).toBe("No matching notes");
	expect(nativeAlert.alert).not.toHaveBeenCalled();
});

it("keeps the rich editor mounted and clean when an opened note receives its disk reread", async () => {
	const h = createHarness();
	await h.select(0);
	const document = h.host.querySelector("[data-rich-note]");
	const control = h.button("editor-source-action");
	await h.select(0, 0);
	expect(h.host.querySelector("[data-rich-note]")).toBe(document);
	h.publishDiskRead(0, "# Authoritative disk content");
	await h.select(0, 1);
	expect(h.host.querySelector("[data-rich-note]")).toBe(document);
	expect(document?.getAttribute("data-note-content")).toBe(
		"# Authoritative disk content",
	);
	expect(h.onUpdateContent).not.toHaveBeenCalled();
	expect(h.diskBytes.get(h.notes[0].id)).toBe("# Authoritative disk content");
	expect(h.button("editor-source-action")).toBe(control);
});

it("keeps the phone rich editor mounted across note opens without dirtying either note", async () => {
	const h = createPhoneHarness();
	const originalDiskBytes = new Map(h.diskBytes);
	await h.renderPhoneNote(0);
	const editor = h.host.querySelector("[data-rich-note]");
	expect(editor?.getAttribute("data-rich-note")).toBe(h.notes[0].id);
	await h.renderPhoneNote(1);

	expect(h.host.querySelector("[data-rich-note]")).toBe(editor);
	expect(editor?.getAttribute("data-rich-note")).toBe(h.notes[1].id);
	expect(h.onUpdateContent).not.toHaveBeenCalled();
	expect(h.diskBytes).toEqual(originalDiskBytes);
});

it("resets phone editing mode when moving from source mode to another note", async () => {
	const h = createPhoneHarness();
	await h.renderPhoneNote(0);
	await act(async () => h.commands().toggleRawEditor?.());
	expect(h.host.querySelector("[data-source-note]")).not.toBeNull();

	await h.renderPhoneNote(1);

	expect(h.host.querySelector("[data-source-note]")).toBeNull();
	expect(
		h.host.querySelector("[data-rich-note]")?.getAttribute("data-rich-note"),
	).toBe(h.notes[1].id);
});

it("shows only the note-list, title, Properties and more buttons in the phone editor header", async () => {
	const h = createPhoneHarness();
	await h.renderPhoneNote(0);
	const toolbar = h.host.querySelector('[data-testid="editor-toolbar"]');
	const controls = [...(toolbar?.querySelectorAll("[data-testid]") ?? [])]
		.map((element) => element.getAttribute("data-testid"))
		.filter((testID) => testID !== "editor-toolbar-title");
	expect(controls).toEqual([
		"editor-note-list-action",
		"editor-filename-action",
		"editor-properties-action",
		"editor-more-action",
	]);
	await act(async () => h.button("editor-note-list-action").click());
	expect(h.openList).toHaveBeenCalledOnce();
	await act(async () => h.button("editor-properties-action").click());
	expect(h.openProperties).toHaveBeenCalledOnce();
	await act(async () => h.button("editor-more-action").click());
	expect(h.controller.onOpenMoreActions).toHaveBeenCalledOnce();
});

it("reports the phone raw editor state for the more-actions menu", async () => {
	const h = createPhoneHarness();
	await h.renderPhoneNote(0);
	expect(h.onRawEditorActiveChange).toHaveBeenLastCalledWith(false);
	await act(async () => h.commands().toggleRawEditor?.());
	expect(h.onRawEditorActiveChange).toHaveBeenLastCalledWith(true);
	await act(async () => h.commands().toggleRawEditor?.());
	expect(h.onRawEditorActiveChange).toHaveBeenLastCalledWith(false);
});

it("keeps the tablet editor header with its type icon, star and raw editor buttons", async () => {
	const h = createHarness();
	await h.select(0);
	for (const testID of [
		"editor-toolbar-type-icon",
		"editor-favorite-action",
		"editor-source-action",
		"editor-more-action",
	])
		expect(h.host.querySelector(`[data-testid="${testID}"]`)).not.toBeNull();
	expect(
		h.host.querySelector('[data-testid="editor-note-list-action"]'),
	).toBeNull();
	expect(
		h.host.querySelector('[data-testid="editor-properties-action"]'),
	).toBeNull();
});

it("replaces a raw document on a new revision without resetting source mode or chrome", async () => {
	const h = createHarness();
	await h.select(0);
	await act(async () => h.button("editor-source-action").click());
	const document = h.host.querySelector("[data-source-note]");
	const control = h.button("editor-source-action");
	h.publishDiskRead(0, "# Authoritative disk content");
	await h.select(0, 1);
	expect(h.host.querySelector("[data-source-note]")).not.toBeNull();
	expect(h.host.querySelector("[data-source-note]")).toBe(document);
	expect(document?.getAttribute("data-note-content")).toBe(
		"# Authoritative disk content",
	);
	expect(h.onUpdateContent).not.toHaveBeenCalled();
	expect(h.button("editor-source-action")).toBe(control);
});

it("keeps the same raw-mode control through note selection and completes its press on the new note", async () => {
	const harness = createHarness();
	await harness.select(0);
	const original = harness.button("editor-source-action");
	await harness.select(1);
	const current = harness.button("editor-source-action");
	expect(current).toBe(original);
	await act(async () => current.click());
	expect(
		harness.host
			.querySelector("[data-source-note]")
			?.getAttribute("data-source-note"),
	).toBe(harness.notes[1].id);
});

it("closes filename editing on note selection without resuming the abandoned edit when returning", async () => {
	const harness = createHarness();
	await harness.select(0);
	await act(async () => harness.button("editor-filename-action").click());
	expect(
		harness.host.querySelector('[data-testid="editor-filename-input"]'),
	).not.toBeNull();
	await harness.select(1);
	expect(
		harness.host.querySelector('[data-testid="editor-filename-input"]'),
	).toBeNull();
	await harness.select(0);
	expect(
		harness.host.querySelector('[data-testid="editor-filename-input"]'),
	).toBeNull();
	expect(harness.button("editor-source-action")).toBeTruthy();
});

it("cancels filename editing and allows a fresh edit on the same note", async () => {
	const harness = createHarness();
	await harness.select(0);
	await act(async () => harness.button("editor-filename-action").click());
	await act(async () => harness.button("editor-filename-cancel").click());
	expect(
		harness.host.querySelector('[data-testid="editor-filename-input"]'),
	).toBeNull();
	expect(harness.button("editor-source-action")).toBeTruthy();
	await act(async () => harness.button("editor-filename-action").click());
	expect(
		harness.host.querySelector('[data-testid="editor-filename-input"]'),
	).not.toBeNull();
});

it("retains the rich editor until its last document read completes", async () => {
	const harness = createHarness();
	const resume = vi.fn();
	let complete = () => {};
	const reading = new Promise<() => void>((resolve) => {
		complete = () => resolve(resume);
	});
	const prepare = vi.fn(() => reading);
	harness.editors.register(prepare);
	await harness.select(0);
	await act(async () => harness.button("editor-source-action").click());
	expect(prepare).toHaveBeenCalledOnce();
	expect(harness.host.querySelector("[data-source-note]")).toBeNull();
	await act(async () => complete());
	expect(harness.host.querySelector("[data-source-note]")).not.toBeNull();
	expect(resume).toHaveBeenCalledOnce();
});

it("waits for disk validation before mounting the cached note body", async () => {
	const harness = createHarness();
	await harness.select(0, 0, { status: "loading", retry: vi.fn() });
	expect(
		harness.host.querySelector('[data-testid="cached-read-only-content"]'),
	).toBeNull();
	expect(
		harness.host.querySelector('[data-testid="note-read-fallback"]'),
	).not.toBeNull();
	expect(harness.host.querySelector("[data-rich-note]")).toBeNull();
	expect(harness.host.querySelector("[data-source-note]")).toBeNull();
});

it("keeps the draft mounted and reports a failed document read instead of switching mode", async () => {
	const harness = createHarness();
	harness.editors.register(() => Promise.reject(new Error("editorNotReady")));
	await harness.select(0);
	await act(async () => harness.button("editor-source-action").click());
	expect(harness.host.querySelector("[data-source-note]")).toBeNull();
	expect(harness.host.querySelector('[role="alert"]')).not.toBeNull();
});

it("does not switch a different note when an older mode request completes", async () => {
	const harness = createHarness();
	const resume = vi.fn();
	let complete = () => {};
	harness.editors.register(
		() =>
			new Promise<() => void>((resolve) => {
				complete = () => resolve(resume);
			}),
	);
	await harness.select(0);
	await act(async () => harness.button("editor-source-action").click());
	await harness.select(1);
	await act(async () => complete());
	expect(harness.host.querySelector("[data-source-note]")).toBeNull();
	expect(resume).toHaveBeenCalledOnce();
});

function createHarness() {
	const host = document.createElement("div");
	root = createRoot(host);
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
				root?.render(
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

function createPhoneHarness() {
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
				root?.render(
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
