import {
	type MouseEvent as ReactMouseEvent,
	useCallback,
	useState,
} from "react";
import { useLatestRef } from "../../hooks/useLatestRef";
import type { AppLocale } from "../../lib/i18n";
import { trackEvent } from "../../lib/telemetry";
import type { VaultEntry } from "../../types";
import { isMarkdownEntry } from "../../utils/typeDefinitions";
import { useContextMenu } from "../useContextMenu";
import {
	NoteListContextMenuNode,
	NoteListRenameDialog,
} from "./NoteListContextMenuView";

export type NoteListContextMenuState = {
	x: number;
	y: number;
	entry: VaultEntry;
};

interface NoteListContextMenuParams {
	locale?: AppLocale;
	onEnterNeighborhood?: (entry: VaultEntry) => void;
	onOpenInNewWindow?: (entry: VaultEntry) => void;
	onRenameFilename?: (path: string, newFilenameStem: string) => void;
	onArchivePaths?: (paths: string[]) => void;
	onDeletePaths?: (paths: string[]) => void;
	onExportPdf?: (entry: VaultEntry) => void;
	onToggleFavorite?: (path: string) => void;
	onToggleOrganized?: (path: string) => void;
	onRevealFile?: (path: string) => void;
	onCopyFilePath?: (path: string) => void;
	canCopyGitUrl?: (entry: VaultEntry) => boolean;
	onCopyGitUrl?: (entry: VaultEntry) => void;
}

function hasNoteListContextActions(
	options: NoteListContextMenuParams & { entry: VaultEntry },
) {
	const {
		entry,
		onEnterNeighborhood,
		onOpenInNewWindow,
		onRenameFilename,
		onArchivePaths,
		onDeletePaths,
		onExportPdf,
		onToggleFavorite,
		onToggleOrganized,
		onRevealFile,
		onCopyFilePath,
		canCopyGitUrl,
		onCopyGitUrl,
	} = options;
	return [
		onOpenInNewWindow,
		onRenameFilename && isMarkdownEntry(entry),
		onEnterNeighborhood && entry.fileKind !== "binary",
		onExportPdf && isMarkdownEntry(entry),
		onArchivePaths && !entry.archived,
		onDeletePaths,
		onToggleFavorite,
		onToggleOrganized && isMarkdownEntry(entry),
		onRevealFile,
		onCopyFilePath,
		onCopyGitUrl && canCopyGitUrl?.(entry),
	].some(Boolean);
}

function useNoteListContextMenuOpening(
	options: NoteListContextMenuParams,
	openMenuAt: (entry: VaultEntry, point: { x: number; y: number }) => void,
) {
	// Callers pass a fresh options object on every render; reading it through a
	// ref keeps this handler stable so the note rows are not re-rendered.
	const optionsRef = useLatestRef(options);
	return useCallback(
		(entry: VaultEntry, event: ReactMouseEvent) => {
			if (!hasNoteListContextActions({ ...optionsRef.current, entry })) return;
			event.preventDefault();
			event.stopPropagation();
			trackEvent("note_item_context_menu_opened");
			openMenuAt(entry, { x: event.clientX, y: event.clientY });
		},
		[openMenuAt, optionsRef],
	);
}

function useNoteListRename(
	onRenameFilename: NoteListContextMenuParams["onRenameFilename"],
) {
	const [renameEntry, setRenameEntry] = useState<VaultEntry | null>(null);
	const closeRenameDialog = useCallback(() => setRenameEntry(null), []);
	const requestRename = useCallback(
		(entry: VaultEntry) => setRenameEntry(entry),
		[],
	);
	const submitRename = useCallback(
		(newFilenameStem: string) => {
			if (!renameEntry) return;
			onRenameFilename?.(renameEntry.path, newFilenameStem);
			setRenameEntry(null);
		},
		[onRenameFilename, renameEntry],
	);
	return { closeRenameDialog, renameEntry, requestRename, submitRename };
}

export function useNoteListContextMenu(options: NoteListContextMenuParams) {
	const { locale = "en", onRenameFilename } = options;
	const {
		closeContextMenu,
		contextMenu,
		contextMenuRef: ctxMenuRef,
		openContextMenuAt,
	} = useContextMenu<VaultEntry>();
	const { closeRenameDialog, renameEntry, requestRename, submitRename } =
		useNoteListRename(onRenameFilename);
	const ctxMenu = contextMenu
		? { ...contextMenu.pos, entry: contextMenu.target }
		: null;

	const handleNoteContextMenu = useNoteListContextMenuOpening(
		options,
		openContextMenuAt,
	);

	const contextMenuNode = (
		<>
			<NoteListContextMenuNode
				{...options}
				ctxMenu={ctxMenu}
				ctxMenuRef={ctxMenuRef}
				locale={locale}
				onRequestRename={onRenameFilename ? requestRename : undefined}
				onClose={closeContextMenu}
			/>
			<NoteListRenameDialog
				entry={renameEntry}
				locale={locale}
				onClose={closeRenameDialog}
				onRename={submitRename}
			/>
		</>
	);

	return {
		handleNoteContextMenu,
		contextMenuNode,
	};
}
