import {
	ClipboardText,
	FolderOpen,
	FolderPlus,
	PencilSimple,
	Plus,
	Trash,
} from "@phosphor-icons/react";
import type { ReactNode, RefObject } from "react";
import { type AppLocale, translate } from "../../lib/i18n";
import {
	ContextMenu,
	ContextMenuItem,
	ContextMenuSeparator,
} from "../ContextMenu";
import { getContextMenuPositionStyle } from "../contextMenuPosition";

export interface FolderContextMenuState {
	path: string;
	rootPath?: string;
	canRenameDelete: boolean;
	x: number;
	y: number;
}

interface FolderContextMenuProps {
	menu: FolderContextMenuState | null;
	menuRef: RefObject<HTMLDivElement | null>;
	onDelete?: (folderPath: string, rootPath?: string) => void;
	onReveal?: (folderPath: string, rootPath?: string) => void;
	onCopyPath?: (folderPath: string, rootPath?: string) => void;
	onCreateFolder?: (folderPath: string, rootPath?: string) => void;
	onCreateNote?: (folderPath: string, rootPath?: string) => void;
	onRename?: (folderPath: string, rootPath?: string) => void;
	locale?: AppLocale;
}

function FolderMenuLabel({ children }: { children: ReactNode }) {
	return <span className="min-w-0 flex-1 truncate text-left">{children}</span>;
}

function FolderMenuAction({
	destructive = false,
	icon,
	label,
	onClick,
	testId,
}: {
	destructive?: boolean;
	icon: ReactNode;
	label: ReactNode;
	onClick: () => void;
	testId?: string;
}) {
	return (
		<ContextMenuItem
			destructive={destructive}
			onClick={onClick}
			testId={testId}
		>
			{icon}
			<FolderMenuLabel>{label}</FolderMenuLabel>
		</ContextMenuItem>
	);
}

interface FolderMutationActionsProps {
	menu: FolderContextMenuState;
	onRename?: FolderContextMenuProps["onRename"];
	onDelete?: FolderContextMenuProps["onDelete"];
	locale: AppLocale;
}

function FolderMutationActions({
	menu,
	onRename,
	onDelete,
	locale,
}: FolderMutationActionsProps) {
	return (
		<>
			{onRename && (
				<FolderMenuAction
					icon={<PencilSimple size={14} className="shrink-0" />}
					label={translate(locale, "sidebar.action.renameFolderMenu")}
					onClick={() => onRename(menu.path, menu.rootPath)}
				/>
			)}
			{onDelete && (
				<>
					<ContextMenuSeparator />
					<FolderMenuAction
						destructive
						icon={<Trash size={14} className="shrink-0" />}
						label={translate(locale, "sidebar.action.deleteFolderMenu")}
						onClick={() => onDelete(menu.path, menu.rootPath)}
						testId="delete-folder-menu-item"
					/>
				</>
			)}
		</>
	);
}

interface FolderConvenienceActionsProps {
	menu: FolderContextMenuState;
	locale: AppLocale;
	onCreateFolder?: FolderContextMenuProps["onCreateFolder"];
	onCreateNote?: FolderContextMenuProps["onCreateNote"];
	onReveal?: FolderContextMenuProps["onReveal"];
	onCopyPath?: FolderContextMenuProps["onCopyPath"];
}

function FolderConvenienceActions({
	menu,
	locale,
	onCreateNote,
	onCreateFolder,
	onReveal,
	onCopyPath,
}: FolderConvenienceActionsProps) {
	return (
		<>
			{onCreateNote && (
				<FolderMenuAction
					icon={<Plus size={14} className="shrink-0" />}
					label={translate(locale, "sidebar.action.createNoteInFolderMenu")}
					onClick={() => onCreateNote(menu.path, menu.rootPath)}
					testId="create-note-in-folder-menu-item"
				/>
			)}
			{onCreateFolder && (
				<FolderMenuAction
					icon={<FolderPlus size={14} className="shrink-0" />}
					label={translate(locale, "sidebar.action.createFolderInFolderMenu")}
					onClick={() => onCreateFolder(menu.path, menu.rootPath)}
					testId="create-folder-in-folder-menu-item"
				/>
			)}
			{onReveal && (
				<FolderMenuAction
					icon={<FolderOpen size={14} className="shrink-0" />}
					label={translate(locale, "sidebar.action.revealFolderMenu")}
					onClick={() => onReveal(menu.path, menu.rootPath)}
					testId="reveal-folder-menu-item"
				/>
			)}
			{onCopyPath && (
				<FolderMenuAction
					icon={<ClipboardText size={14} className="shrink-0" />}
					label={translate(locale, "sidebar.action.copyFolderPathMenu")}
					onClick={() => onCopyPath(menu.path, menu.rootPath)}
					testId="copy-folder-path-menu-item"
				/>
			)}
		</>
	);
}

export function FolderContextMenu(props: FolderContextMenuProps) {
	const {
		menu,
		menuRef,
		onDelete,
		onReveal,
		onCopyPath,
		onCreateFolder,
		onCreateNote,
		onRename,
		locale = "en",
	} = props;

	if (!menu) return null;
	const canRenameDeleteFolder = menu.canRenameDelete && menu.path.length > 0;

	return (
		<ContextMenu
			innerRef={menuRef}
			style={getContextMenuPositionStyle(menu)}
			dataTestId="folder-context-menu"
		>
			<FolderConvenienceActions
				menu={menu}
				locale={locale}
				onCreateNote={onCreateNote}
				onCreateFolder={onCreateFolder}
				onReveal={onReveal}
				onCopyPath={onCopyPath}
			/>
			{canRenameDeleteFolder && (
				<FolderMutationActions
					menu={menu}
					onRename={onRename}
					onDelete={onDelete}
					locale={locale}
				/>
			)}
		</ContextMenu>
	);
}
