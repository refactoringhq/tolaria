import { useCallback, useState } from "react";
import type { FolderCreationParent, SidebarSelection } from "../../types";
import { folderNodeKey } from "./folderTreeUtils";

interface FolderCreationInput {
	closeCreateForm: () => void;
	expandFolder: (key: string) => void;
	onCreateFolder?: (
		name: string,
		parent?: FolderCreationParent,
	) => Promise<boolean> | boolean;
	openCreateForm: () => void;
	selection: SidebarSelection;
}

function folderCreationParent(
	path: string,
	rootPath?: string,
): FolderCreationParent {
	return rootPath ? { path, rootPath } : { path };
}

function creationParentForSelection(
	selection: SidebarSelection,
): FolderCreationParent | undefined {
	if (selection.kind !== "folder") return undefined;
	return folderCreationParent(selection.path, selection.rootPath);
}

/** Creates folders below the folder whose menu was used, or else below the selected one. */
export function useFolderCreation({
	closeCreateForm,
	expandFolder,
	onCreateFolder,
	openCreateForm,
	selection,
}: FolderCreationInput) {
	const [creationParent, setCreationParent] = useState<
		FolderCreationParent | undefined
	>(undefined);
	const createInFolder = useCallback(
		(path: string, rootPath?: string) => {
			setCreationParent(folderCreationParent(path, rootPath));
			openCreateForm();
		},
		[openCreateForm],
	);
	const createInSelection = useCallback(() => {
		setCreationParent(undefined);
		openCreateForm();
	}, [openCreateForm]);
	const cancelCreation = useCallback(() => {
		closeCreateForm();
		setCreationParent(undefined);
	}, [closeCreateForm]);
	const submitCreation = useCallback(
		async (value: string) => {
			const nextName = value.trim();
			if (!nextName || !onCreateFolder) {
				cancelCreation();
				return true;
			}

			const parent = creationParent ?? creationParentForSelection(selection);
			const created = await onCreateFolder(nextName, parent);
			if (!created) return created;

			cancelCreation();
			if (parent?.path) expandFolder(folderNodeKey(parent));
			return created;
		},
		[cancelCreation, creationParent, expandFolder, onCreateFolder, selection],
	);
	return {
		cancelCreation,
		createInFolder,
		createInSelection,
		creationParent,
		submitCreation,
	};
}
