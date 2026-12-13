import {
	type MouseEvent as ReactMouseEvent,
	useCallback,
	useState,
} from "react";
import type { AppLocale } from "../../lib/i18n";
import type { ModifiedFile, VaultEntry } from "../../types";
import type { ContextMenuPoint } from "../contextMenuPosition";
import { useContextMenu } from "../useContextMenu";
import {
	ChangeConfirmDialog,
	ChangesContextMenuNode,
} from "./NoteListChangesMenuView";

interface ChangesContextMenuParams {
	isChangesView: boolean;
	onDiscardFile?: (relativePath: string) => Promise<void>;
	modifiedFiles?: ModifiedFile[];
	locale?: AppLocale;
}

type ChangeAction = "discard" | "restore";

export type ChangeActionTarget = {
	entry: VaultEntry;
	action: ChangeAction;
	relativePath: string;
};
type ChangeActionState = ChangeActionTarget | null;

export type ChangesContextMenuState = {
	x: number;
	y: number;
	entry: VaultEntry;
};

type SetActionTarget = (target: ChangeActionTarget | null) => void;

function resolveChangeActionTarget(
	entry: VaultEntry,
	modifiedFiles?: ModifiedFile[],
): ChangeActionTarget | null {
	const file = modifiedFiles?.find(
		({ path, relativePath }) =>
			path === entry.path || entry.path.endsWith(`/${relativePath}`),
	);
	if (!file) return null;
	return {
		entry,
		action: file.status === "deleted" ? "restore" : "discard",
		relativePath: file.relativePath,
	};
}

function useChangesContextMenuOpening(
	isChangesView: boolean,
	onDiscardFile: ChangesContextMenuParams["onDiscardFile"],
	openMenuAt: (entry: VaultEntry, point: ContextMenuPoint) => void,
) {
	const openContextMenuForEntry = useCallback(
		(entry: VaultEntry, point: ContextMenuPoint) => {
			if (isChangesView && onDiscardFile) openMenuAt(entry, point);
		},
		[isChangesView, onDiscardFile, openMenuAt],
	);
	const handleNoteContextMenu = useCallback(
		(entry: VaultEntry, event: ReactMouseEvent) => {
			event.preventDefault();
			event.stopPropagation();
			openContextMenuForEntry(entry, { x: event.clientX, y: event.clientY });
		},
		[openContextMenuForEntry],
	);
	return { handleNoteContextMenu, openContextMenuForEntry };
}

function useChangeActionConfirm(
	onDiscardFile: ChangesContextMenuParams["onDiscardFile"],
) {
	const [actionTarget, setActionTarget] = useState<ChangeActionState>(null);
	const onConfirm = useCallback(async () => {
		if (!actionTarget || !onDiscardFile) return;
		await onDiscardFile(actionTarget.relativePath);
		setActionTarget(null);
	}, [actionTarget, onDiscardFile]);
	const onCancel = useCallback(() => setActionTarget(null), []);
	return { actionTarget, onCancel, onConfirm, setActionTarget };
}

function useMenuActionSelection(
	menuActionTarget: ChangeActionTarget | null,
	setActionTarget: SetActionTarget,
	closeCtxMenu: () => void,
): () => void {
	return useCallback(() => {
		if (!menuActionTarget) return;
		setActionTarget(menuActionTarget);
		closeCtxMenu();
	}, [closeCtxMenu, menuActionTarget, setActionTarget]);
}

export function useChangesContextMenu({
	isChangesView,
	onDiscardFile,
	modifiedFiles,
	locale = "en",
}: ChangesContextMenuParams) {
	const menu = useContextMenu<VaultEntry>();
	const ctxMenu = menu.contextMenu
		? { ...menu.contextMenu.pos, entry: menu.contextMenu.target }
		: null;
	const { actionTarget, onCancel, onConfirm, setActionTarget } =
		useChangeActionConfirm(onDiscardFile);

	const { handleNoteContextMenu, openContextMenuForEntry } =
		useChangesContextMenuOpening(
			isChangesView,
			onDiscardFile,
			menu.openContextMenuAt,
		);

	const menuActionTarget = ctxMenu
		? resolveChangeActionTarget(ctxMenu.entry, modifiedFiles)
		: null;
	const onSelect = useMenuActionSelection(
		menuActionTarget,
		setActionTarget,
		menu.closeContextMenu,
	);

	return {
		handleNoteContextMenu,
		openContextMenuForEntry,
		contextMenuNode: (
			<ChangesContextMenuNode
				ctxMenu={ctxMenu}
				ctxMenuRef={menu.contextMenuRef}
				actionTarget={menuActionTarget}
				locale={locale}
				onSelect={onSelect}
			/>
		),
		dialogNode: (
			<ChangeConfirmDialog
				actionTarget={actionTarget}
				locale={locale}
				onCancel={onCancel}
				onConfirm={onConfirm}
			/>
		),
	};
}
