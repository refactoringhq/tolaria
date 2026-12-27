import { useMemo } from "react";
import { useShownVaultLabel } from "../../hooks/useCurrentVault";
import { type AppLocale, translate } from "../../lib/i18n";
import type { FolderNode } from "../../types";
import { folderNodeKey } from "./folderTreeUtils";

interface DisplayedFoldersInput {
	folders: FolderNode[];
	expanded: Record<string, boolean>;
	vaultRootPath: string | undefined;
	locale: AppLocale;
}

function vaultRootLabel(vaultRootPath: string, locale: AppLocale): string {
	const trimmed = vaultRootPath.trim().replace(/[\\/]+$/g, "");
	return (
		trimmed.split(/[\\/]/).filter(Boolean).pop() ||
		translate(locale, "status.vault.default")
	);
}

function buildRootNode(
	folders: FolderNode[],
	vaultRootPath: string | undefined,
	name: string,
): FolderNode | null {
	if (!vaultRootPath?.trim()) return null;
	return {
		name,
		path: "",
		rootPath: vaultRootPath,
		children: folders,
	};
}

/** The folders below a row for the vault itself, which starts out open. */
export function useDisplayedFolders({
	folders,
	expanded,
	vaultRootPath,
	locale,
}: DisplayedFoldersInput) {
	const rootName = useShownVaultLabel(
		vaultRootLabel(vaultRootPath ?? "", locale),
		locale,
	);
	return useMemo(() => {
		if (folders.some((folder) => folder.rootPath)) {
			const expandedRoots = Object.fromEntries(
				folders
					.filter((folder) => folder.path === "" && folder.rootPath)
					.map((folder) => [folderNodeKey(folder), true]),
			);
			return {
				displayedExpanded: { ...expandedRoots, ...expanded },
				displayedFolders: folders,
			};
		}
		const rootNode = buildRootNode(folders, vaultRootPath, rootName);
		return {
			displayedExpanded: rootNode
				? { [folderNodeKey(rootNode)]: true, ...expanded }
				: expanded,
			displayedFolders: rootNode ? [rootNode] : folders,
		};
	}, [expanded, folders, rootName, vaultRootPath]);
}
