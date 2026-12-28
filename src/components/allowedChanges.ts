import type { ComponentProps } from "react";
import { useVaultAccess } from "../hooks/useVaultAccess";
import { canChangeVault, canWritePath } from "../lib/sharing/vaultAccess";
import type {
	OpenNoteActionOptions,
	WorkspaceListOptions,
} from "./appWorkspacePaneProps";
import type { LazyEditor } from "./LazyEditor";
import type { Sidebar } from "./Sidebar";

type SidebarProps = ComponentProps<typeof Sidebar>;
type EditorProps = ComponentProps<typeof LazyEditor>;

/** The props a pane also works without: an action whose callback is missing is not offered. */
type Optional<Props> = {
	[Name in keyof Props]-?: undefined extends Props[Name] ? Name : never;
}[keyof Props];

interface Panes {
	sidebar: object;
	list: WorkspaceListOptions;
	editor: Pick<EditorProps, "activeTabPath">;
	noteActions: OpenNoteActionOptions;
}

const SIDEBAR_CHANGES = new Set<Optional<SidebarProps>>([
	"onCreateFolder",
	"onCreateNewType",
	"onCreateType",
	"onCreateView",
	"onCanDropNoteOnFolder",
	"onCustomizeType",
	"onDeleteFolder",
	"onDeleteType",
	"onDeleteView",
	"onEditView",
	"onMoveNoteToFolder",
	"onRenameFolder",
	"onRenameSection",
	"onReorderFavorites",
	"onReorderSections",
	"onReorderViews",
	"onStartRenameFolder",
	"onToggleTypeVisibility",
	"onUpdateTypeTemplate",
	"onUpdateViewDefinition",
]);

const LIST_CHANGES = new Set<Optional<WorkspaceListOptions["notes"]>>([
	"onBulkArchive",
	"onBulkDeletePermanently",
	"onBulkOrganize",
	"onCreateNote",
	"onDiscardFile",
	"onRenameFilename",
	"onToggleFavorite",
	"onToggleOrganized",
	"onUpdateAllNotesNoteListProperties",
	"onUpdateInboxNoteListProperties",
	"onUpdateTypeSort",
	"onUpdateViewDefinition",
]);

/** From within a note: what adds, moves or removes files. */
const FILE_CHANGES = new Set<Optional<EditorProps>>([
	"onChangeWorkspace",
	"onCreateAndOpenNote",
	"onCreateMissingType",
	"onCreateNote",
	"onDeleteNote",
	"onRenameFilename",
]);

/** What writes into the open note itself. */
const NOTE_CHANGES = new Set<Optional<EditorProps>>([
	"onAddProperty",
	"onArchiveNote",
	"onDeleteProperty",
	"onInitializeProperties",
	"onToggleFavorite",
	"onToggleOrganized",
	"onUnarchiveNote",
	"onUpdateFrontmatter",
]);

function without<Props extends object>(
	props: Props,
	names: ReadonlySet<string>,
): Props {
	return Object.fromEntries(
		Object.entries(props).filter(([name]) => !names.has(name)),
	) as Props;
}

/**
 * The panes' props with only the actions the user may take in this vault (TOL-640): a viewer's
 * vault and one whose subscription has ended show their notes and offer nothing that changes them.
 */
export function useAllowedChanges<Props extends Panes>(panes: Props): Props {
	const access = useVaultAccess();
	if (canChangeVault(access)) return panes;

	const { sidebar, list, editor, noteActions } = panes;
	const noteCanChange = canWritePath(access, editor.activeTabPath ?? "");
	const ofTheNote = <Actions extends object>(actions: Actions) =>
		noteCanChange ? actions : without(actions, NOTE_CHANGES);
	return {
		...panes,
		sidebar: without(sidebar, SIDEBAR_CHANGES),
		list: { ...list, notes: without(list.notes, LIST_CHANGES) },
		editor: ofTheNote(without(editor, FILE_CHANGES)),
		noteActions: {
			...noteActions,
			actions: ofTheNote(without(noteActions.actions, FILE_CHANGES)),
		},
	};
}
