import {
	type MouseEvent as ReactMouseEvent,
	type RefObject,
	useCallback,
	useState,
} from "react";
import type { AppLocale } from "../../lib/i18n";
import type { ModifiedFile, VaultEntry } from "../../types";
import type { ContextMenuPoint } from "../contextMenuPosition";
import { useSidebarContextMenu } from "../sidebar/sidebarHooks";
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

function useChangeConfirmHandler(
	actionTarget: ChangeActionTarget | null,
	onDiscardFile: ChangesContextMenuParams["onDiscardFile"],
	setActionTarget: SetActionTarget,
): () => Promise<void> {
	return useCallback(async () => {
		if (!actionTarget || !onDiscardFile) return;
		await onDiscardFile(actionTarget.relativePath);
		setActionTarget(null);
	}, [actionTarget, onDiscardFile, setActionTarget]);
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

function useChangesContextMenuContent({
	ctxMenu,
	ctxMenuRef,
	actionTarget,
	menuActionTarget,
	onDiscardFile,
	setActionTarget,
	closeContextMenu,
	locale,
}: {
	ctxMenu: ChangesContextMenuState | null;
	ctxMenuRef: RefObject<HTMLDivElement | null>;
	actionTarget: ChangeActionTarget | null;
	menuActionTarget: ChangeActionState;
	onDiscardFile: ChangesContextMenuParams["onDiscardFile"];
	setActionTarget: SetActionTarget;
	closeContextMenu: () => void;
	locale: AppLocale;
}) {
	const onSelect = useMenuActionSelection(
		menuActionTarget,
		setActionTarget,
		closeContextMenu,
	);
	const onConfirm = useChangeConfirmHandler(
		actionTarget,
		onDiscardFile,
		setActionTarget,
	);
	return {
		contextMenuNode: (
			<ChangesContextMenuNode
				ctxMenu={ctxMenu}
				ctxMenuRef={ctxMenuRef}
				actionTarget={menuActionTarget}
				locale={locale}
				onSelect={onSelect}
			/>
		),
		dialogNode: (
			<ChangeConfirmDialog
				actionTarget={actionTarget}
				locale={locale}
				onCancel={() => setActionTarget(null)}
				onConfirm={onConfirm}
			/>
		),
	};
}

export function useChangesContextMenu({
	isChangesView,
	onDiscardFile,
	modifiedFiles,
	locale = "en",
}: ChangesContextMenuParams) {
	const {
		closeContextMenu: closeCtxMenu,
		contextMenu,
		contextMenuRef: ctxMenuRef,
		openContextMenuAt,
	} = useSidebarContextMenu<VaultEntry>();
	const ctxMenu = contextMenu
		? { ...contextMenu.pos, entry: contextMenu.target }
		: null;
	const [actionTarget, setActionTarget] = useState<ChangeActionState>(null);

	const { handleNoteContextMenu, openContextMenuForEntry } =
		useChangesContextMenuOpening(
			isChangesView,
			onDiscardFile,
			openContextMenuAt,
		);

	const menuActionTarget = ctxMenu
		? resolveChangeActionTarget(ctxMenu.entry, modifiedFiles)
		: null;
	const { contextMenuNode, dialogNode } = useChangesContextMenuContent({
		ctxMenu,
		ctxMenuRef,
		actionTarget,
		menuActionTarget,
		onDiscardFile,
		setActionTarget,
		closeContextMenu: closeCtxMenu,
		locale,
	});

	return {
		handleNoteContextMenu,
		openContextMenuForEntry,
		contextMenuNode,
		dialogNode,
	};
}
