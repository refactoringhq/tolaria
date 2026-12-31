import { useCallback, useMemo } from "react";
import { type AppLocale, type TranslationKey, translate } from "../lib/i18n";
import { localizedStreamErrorMessage as localizedErrorMessage } from "../lib/localizedStreamError";
import type { SidebarSelection } from "../types";
import type { NotePath, VaultPath } from "../utils/notePathIdentity";
import { copyLocalPath, openLocalFile, revealLocalPath } from "../utils/url";
import { vaultRelativePathInsideRoot } from "../utils/vaultPathContainment";
import { folderAbsolutePath } from "./folder-actions/folderActionUtils";

export interface FolderFileActions {
	copyFolderPath: (folderPath: string, rootPath?: string) => void;
	revealFolder: (folderPath: string, rootPath?: string) => void;
}

interface LocalFileActionsInput {
	locale: AppLocale;
	selection: SidebarSelection;
	setToastMessage: (message: string) => void;
	vaultPath: VaultPath;
	vaultPaths: readonly VaultPath[];
}

interface UseFileActionsInput extends LocalFileActionsInput {
	/** Whether the vault's files are on this computer. A browser has none to show, open or copy the path of. */
	localVaults: boolean;
}

type FileActions = ReturnType<typeof useLocalFileActions>;

const NO_FILE_ACTIONS: Partial<FileActions> = {};

type FileActionErrorKey = Extract<
	TranslationKey,
	| "fileActions.error.copyFolderPath"
	| "fileActions.error.copyPath"
	| "fileActions.error.openFile"
	| "fileActions.error.revealPath"
>;

function fileActionErrorDetail(locale: AppLocale, error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	return localizedErrorMessage({ message, locale });
}

export function fileActionErrorMessage(
	locale: AppLocale,
	key: FileActionErrorKey,
	error: unknown,
): string {
	return translate(locale, key, {
		detail: fileActionErrorDetail(locale, error),
	});
}

/** What can be done with a vault's files; menus and commands leave out what is missing here. */
export function useFileActions({
	localVaults,
	...input
}: UseFileActionsInput): Partial<FileActions> {
	const actions = useLocalFileActions(input);
	return localVaults ? actions : NO_FILE_ACTIONS;
}

function useLocalFileActions({
	locale,
	selection,
	setToastMessage,
	vaultPath,
	vaultPaths,
}: LocalFileActionsInput) {
	const revealFile = useCallback(
		(path: NotePath) => {
			void revealLocalPath(path).catch((error) => {
				setToastMessage(
					fileActionErrorMessage(locale, "fileActions.error.revealPath", error),
				);
			});
		},
		[locale, setToastMessage],
	);

	const copyFilePath = useCallback(
		(path: NotePath) => {
			void copyLocalPath(path)
				.then(() =>
					setToastMessage(translate(locale, "fileActions.copied.filePath")),
				)
				.catch((error) => {
					setToastMessage(
						fileActionErrorMessage(locale, "fileActions.error.copyPath", error),
					);
				});
		},
		[locale, setToastMessage],
	);

	const openExternalFile = useCallback(
		(path: NotePath) => {
			const owner = owningVault(path, vaultPaths);
			void openLocalFile(path, owner ?? vaultPath).catch((error) => {
				setToastMessage(
					fileActionErrorMessage(locale, "fileActions.error.openFile", error),
				);
			});
		},
		[locale, setToastMessage, vaultPath, vaultPaths],
	);

	const { folderActions, copySelectedFolderPath, revealSelectedFolder } =
		useFolderActions({
			locale,
			selection,
			setToastMessage,
			vaultPath,
			revealFile,
		});

	return useMemo(
		() => ({
			copyFilePath,
			copySelectedFolderPath,
			folderActions,
			openExternalFile,
			revealFile,
			revealSelectedFolder,
		}),
		[
			copyFilePath,
			copySelectedFolderPath,
			folderActions,
			openExternalFile,
			revealFile,
			revealSelectedFolder,
		],
	);
}

function useFolderActions({
	locale,
	selection,
	setToastMessage,
	vaultPath,
	revealFile,
}: Omit<LocalFileActionsInput, "vaultPaths"> & {
	revealFile: (path: NotePath) => void;
}) {
	const resolveFolderPath = useCallback(
		(folderPath: string, rootPath?: string) =>
			folderAbsolutePath({ vaultPath: rootPath ?? vaultPath, folderPath }),
		[vaultPath],
	);

	const folderActions = useMemo<FolderFileActions>(
		() => ({
			copyFolderPath: (folderPath, rootPath) => {
				const absolutePath = resolveFolderPath(folderPath, rootPath);
				void copyLocalPath(absolutePath)
					.then(() =>
						setToastMessage(translate(locale, "fileActions.copied.folderPath")),
					)
					.catch((error) => {
						setToastMessage(
							fileActionErrorMessage(
								locale,
								"fileActions.error.copyFolderPath",
								error,
							),
						);
					});
			},
			revealFolder: (folderPath, rootPath) =>
				revealFile(resolveFolderPath(folderPath, rootPath)),
		}),
		[locale, resolveFolderPath, revealFile, setToastMessage],
	);

	const revealSelectedFolder = useCallback(() => {
		if (selection.kind !== "folder") return;
		revealFile(resolveFolderPath(selection.path, selection.rootPath));
	}, [resolveFolderPath, revealFile, selection]);

	const copySelectedFolderPath = useCallback(() => {
		if (selection.kind !== "folder") return;
		const absolutePath = resolveFolderPath(selection.path, selection.rootPath);
		void copyLocalPath(absolutePath)
			.then(() =>
				setToastMessage(translate(locale, "fileActions.copied.folderPath")),
			)
			.catch((error) => {
				setToastMessage(
					fileActionErrorMessage(
						locale,
						"fileActions.error.copyFolderPath",
						error,
					),
				);
			});
	}, [locale, resolveFolderPath, selection, setToastMessage]);

	return { folderActions, copySelectedFolderPath, revealSelectedFolder };
}

function owningVault(path: NotePath, roots: readonly VaultPath[]) {
	return roots
		.filter((root) => vaultRelativePathInsideRoot(path, root) !== null)
		.sort((a, b) => b.length - a.length)[0];
}
