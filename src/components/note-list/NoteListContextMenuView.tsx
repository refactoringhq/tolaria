import {
	Archive,
	ArrowSquareOut,
	CheckCircle,
	ClipboardText,
	FilePdf,
	FolderOpen,
	GitBranch,
	type Icon,
	MapTrifold,
	PencilSimple,
	Star,
	Trash,
} from "@phosphor-icons/react";
import { Fragment, type RefObject } from "react";
import {
	APP_COMMAND_IDS,
	type AppCommandId,
	getAppCommandShortcutDisplay,
} from "../../hooks/appCommandCatalog";
import { type AppLocale, type TranslationKey, translate } from "../../lib/i18n";
import { trackEvent } from "../../lib/telemetry";
import type { VaultEntry } from "../../types";
import { isMarkdownEntry } from "../../utils/typeDefinitions";
import {
	ContextMenu,
	ContextMenuItem,
	ContextMenuSeparator,
} from "../ContextMenu";
import { getContextMenuPositionStyle } from "../contextMenuPosition";
import type { NoteListContextMenuState } from "./NoteListContextMenu";

interface NoteListContextMenuItem {
	destructive?: boolean;
	icon: Icon;
	iconWeight?: "bold" | "fill" | "regular";
	label: string;
	onSelect: () => void;
	shortcut?: string;
}

type SelectContextAction = (action: string, run: () => void) => void;

interface NoteListContextMenuNodeProps {
	ctxMenu: NoteListContextMenuState | null;
	ctxMenuRef: RefObject<HTMLDivElement | null>;
	locale: AppLocale;
	onEnterNeighborhood?: (entry: VaultEntry) => void;
	onOpenInNewWindow?: (entry: VaultEntry) => void;
	onRequestRename?: (entry: VaultEntry) => void;
	onArchivePaths?: (paths: string[]) => void;
	onDeletePaths?: (paths: string[]) => void;
	onExportPdf?: (entry: VaultEntry) => void;
	onToggleFavorite?: (path: string) => void;
	onToggleOrganized?: (path: string) => void;
	onRevealFile?: (path: string) => void;
	onCopyFilePath?: (path: string) => void;
	canCopyGitUrl?: (entry: VaultEntry) => boolean;
	onCopyGitUrl?: (entry: VaultEntry) => void;
	onClose: () => void;
}

type BuildContextMenuItemsParams = Pick<
	NoteListContextMenuNodeProps,
	| "locale"
	| "onEnterNeighborhood"
	| "onOpenInNewWindow"
	| "onRequestRename"
	| "onArchivePaths"
	| "onDeletePaths"
	| "onExportPdf"
	| "onToggleFavorite"
	| "onToggleOrganized"
	| "onRevealFile"
	| "onCopyFilePath"
	| "canCopyGitUrl"
	| "onCopyGitUrl"
>;

type ContextMenuRunner = (() => void) | null;

interface ContextMenuItemSpec {
	action: string;
	destructive?: boolean;
	icon: Icon;
	iconWeight?: (entry: VaultEntry) => "fill" | "regular";
	label: (entry: VaultEntry) => TranslationKey;
	runner: (
		props: BuildContextMenuItemsParams,
		entry: VaultEntry,
	) => ContextMenuRunner;
	shortcut?: AppCommandId;
}

function fillWhen(active: boolean | undefined): "fill" | "regular" {
	return active ? "fill" : "regular";
}

function bindEntry(
	handler: ((entry: VaultEntry) => void) | undefined,
	entry: VaultEntry,
): ContextMenuRunner {
	return handler ? () => handler(entry) : null;
}

function bindPath(
	handler: ((path: string) => void) | undefined,
	entry: VaultEntry,
): ContextMenuRunner {
	return handler ? () => handler(entry.path) : null;
}

function bindPaths(
	handler: ((paths: string[]) => void) | undefined,
	entry: VaultEntry,
): ContextMenuRunner {
	return handler ? () => handler([entry.path]) : null;
}

function onlyMarkdown(entry: VaultEntry, runner: ContextMenuRunner) {
	return isMarkdownEntry(entry) ? runner : null;
}

function copyGitUrlRunner(
	props: BuildContextMenuItemsParams,
	entry: VaultEntry,
): ContextMenuRunner {
	if (!props.canCopyGitUrl?.(entry)) return null;
	return bindEntry(props.onCopyGitUrl, entry);
}

const CONTEXT_MENU_ITEM_SPECS: ContextMenuItemSpec[] = [
	{
		action: "open_new_window",
		icon: ArrowSquareOut,
		label: () => "command.note.openNewWindow",
		runner: (props, entry) => bindEntry(props.onOpenInNewWindow, entry),
		shortcut: APP_COMMAND_IDS.noteOpenInNewWindow,
	},
	{
		action: "toggle_favorite",
		icon: Star,
		iconWeight: (entry) => fillWhen(entry.favorite),
		label: (entry) =>
			entry.favorite
				? "command.note.removeFavorite"
				: "command.note.addFavorite",
		runner: (props, entry) => bindPath(props.onToggleFavorite, entry),
		shortcut: APP_COMMAND_IDS.noteToggleFavorite,
	},
	{
		action: "toggle_organized",
		icon: CheckCircle,
		iconWeight: (entry) => fillWhen(entry.organized),
		label: (entry) =>
			entry.organized
				? "command.note.markUnorganized"
				: "command.note.markOrganized",
		runner: (props, entry) =>
			onlyMarkdown(entry, bindPath(props.onToggleOrganized, entry)),
		shortcut: APP_COMMAND_IDS.noteToggleOrganized,
	},
	{
		action: "rename_filename",
		icon: PencilSimple,
		label: () => "noteList.context.renameNote",
		runner: (props, entry) =>
			onlyMarkdown(entry, bindEntry(props.onRequestRename, entry)),
	},
	{
		action: "open_neighborhood",
		icon: MapTrifold,
		label: () => "editor.toolbar.openNeighborhood",
		runner: (props, entry) =>
			entry.fileKind === "binary"
				? null
				: bindEntry(props.onEnterNeighborhood, entry),
	},
	{
		action: "reveal_file",
		icon: FolderOpen,
		label: () => "editor.toolbar.revealFile",
		runner: (props, entry) => bindPath(props.onRevealFile, entry),
	},
	{
		action: "copy_file_path",
		icon: ClipboardText,
		label: () => "editor.toolbar.copyFilePath",
		runner: (props, entry) => bindPath(props.onCopyFilePath, entry),
	},
	{
		action: "copy_git_url",
		icon: GitBranch,
		label: () => "editor.toolbar.copyNoteGitUrl",
		runner: copyGitUrlRunner,
	},
	{
		action: "export_pdf",
		icon: FilePdf,
		label: () => "editor.toolbar.exportPdf",
		runner: (props, entry) =>
			onlyMarkdown(entry, bindEntry(props.onExportPdf, entry)),
		shortcut: APP_COMMAND_IDS.noteExportPdf,
	},
	{
		action: "archive",
		icon: Archive,
		label: () => "editor.toolbar.archive",
		runner: (props, entry) =>
			entry.archived ? null : bindPaths(props.onArchivePaths, entry),
	},
	{
		action: "delete",
		destructive: true,
		icon: Trash,
		label: () => "editor.toolbar.delete",
		runner: (props, entry) => bindPaths(props.onDeletePaths, entry),
		shortcut: APP_COMMAND_IDS.noteDelete,
	},
];

interface ContextMenuItemContext {
	entry: VaultEntry;
	locale: AppLocale;
	selectAction: SelectContextAction;
}

function toContextMenuItem(
	spec: ContextMenuItemSpec,
	run: () => void,
	context: ContextMenuItemContext,
): NoteListContextMenuItem {
	const { entry, locale, selectAction } = context;
	return {
		destructive: spec.destructive,
		icon: spec.icon,
		iconWeight: spec.iconWeight?.(entry),
		label: translate(locale, spec.label(entry)),
		onSelect: () => {
			selectAction(spec.action, run);
		},
		shortcut: spec.shortcut && getAppCommandShortcutDisplay(spec.shortcut),
	};
}

function buildContextMenuItems(
	props: BuildContextMenuItemsParams,
	entry: VaultEntry,
	selectAction: SelectContextAction,
): NoteListContextMenuItem[] {
	const context = { entry, locale: props.locale, selectAction };
	return CONTEXT_MENU_ITEM_SPECS.flatMap((spec) => {
		const run = spec.runner(props, entry);
		return run ? [toContextMenuItem(spec, run, context)] : [];
	});
}

interface NoteListContextMenuButtonProps {
	item: NoteListContextMenuItem;
}

function NoteListContextMenuButton({ item }: NoteListContextMenuButtonProps) {
	const IconComponent = item.icon;
	return (
		<ContextMenuItem destructive={item.destructive} onClick={item.onSelect}>
			<IconComponent size={14} weight={item.iconWeight} className="shrink-0" />
			<span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
			{item.shortcut && (
				<span className="ml-4 shrink-0 text-xs text-muted-foreground">
					{item.shortcut}
				</span>
			)}
		</ContextMenuItem>
	);
}

export function NoteListContextMenuNode(props: NoteListContextMenuNodeProps) {
	const { ctxMenu, ctxMenuRef, onClose } = props;

	if (!ctxMenu) return null;

	const selectAction = (action: string, run: () => void) => {
		trackEvent("note_item_context_menu_action", { action });
		onClose();
		run();
	};
	const items = buildContextMenuItems(props, ctxMenu.entry, selectAction);

	return (
		<ContextMenu
			innerRef={ctxMenuRef}
			style={getContextMenuPositionStyle(ctxMenu)}
			dataTestId="note-list-context-menu"
		>
			{items.map((item) => (
				<Fragment key={item.label}>
					{item.destructive && <ContextMenuSeparator />}
					<NoteListContextMenuButton item={item} />
				</Fragment>
			))}
		</ContextMenu>
	);
}

export { NoteListRenameDialog } from "./NoteListRenameDialog";
