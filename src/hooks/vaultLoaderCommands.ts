import { invoke } from "@tauri-apps/api/core";
import type { VaultOption } from "../components/status-bar/types";
import { createVaultBackend } from "../lib/vaultBackend";
import { isTauri, mockInvoke } from "../mock-tauri";
import type { FolderNode, GitPushResult, VaultEntry, ViewFile } from "../types";
import { withBaseViews } from "../utils/baseViews";
import {
	normalizeVaultEntries,
	normalizeViewFiles,
} from "../utils/vaultMetadataNormalization";
import {
	isNonBlankWorkspacePath,
	uniqueNonBlankWorkspacePaths,
	workspacePathOrEmpty,
} from "../utils/workspacePaths";
import { workspaceIdentityFromVault } from "../utils/workspaces";

interface TauriCallOptions {
	command: string;
	tauriArgs: Record<string, unknown>;
	mockArgs?: Record<string, unknown>;
}

interface VaultPathOptions {
	vaultPath: string;
}

interface EmptyResultReloadOptions {
	forceReload?: boolean;
	reloadIfEmpty?: boolean;
}

type VaultEntriesOptions = VaultPathOptions & EmptyResultReloadOptions;

interface MountedVaultEntriesOptions
	extends VaultPathOptions,
		EmptyResultReloadOptions {
	defaultWorkspacePath?: string | null;
	includeFallbackVault?: boolean;
	vaults?: VaultOption[];
}

type MountedVaultFoldersOptions = MountedVaultEntriesOptions;
type MountedVaultViewsOptions = MountedVaultEntriesOptions;

type WorkspaceEntryLoadOptions = EmptyResultReloadOptions;

interface CommitWithPushOptions extends VaultPathOptions {
	message: string;
}

interface LoadedVaultData {
	entries: VaultEntry[];
}

export interface LoadedStartupVaultData extends LoadedVaultData {
	reconciliation: Promise<VaultEntry[]> | null;
	source: "scan" | "snapshot";
}

interface LoadedVaultChrome {
	folders: FolderNode[];
	views: ViewFile[];
}

export function hasVaultPath({ vaultPath }: VaultPathOptions): boolean {
	return isNonBlankWorkspacePath(vaultPath);
}

export function tauriCall<T>({
	command,
	tauriArgs,
	mockArgs,
}: TauriCallOptions): Promise<T> {
	return isTauri()
		? invoke<T>(command, tauriArgs)
		: mockInvoke<T>(command, mockArgs ?? tauriArgs);
}

export async function checkVaultPathAvailability({
	vaultPath,
}: VaultPathOptions): Promise<boolean | null> {
	if (!hasVaultPath({ vaultPath })) return false;

	try {
		return await tauriCall<boolean>({
			command: "check_vault_exists",
			tauriArgs: { path: vaultPath },
		});
	} catch {
		return null;
	}
}

function loadVaultEntriesWithCommand({
	vaultPath,
	command,
}: VaultPathOptions & { command: string }): Promise<VaultEntry[]> {
	const backend = createVaultBackend(vaultPath);
	const loader =
		command === "reload_vault" ? backend.files.reload : backend.files.list;
	return loader().then((entries) => normalizeVaultEntries(entries, vaultPath));
}

function isMountedVault(
	vault: VaultOption,
	path: string,
	primaryPaths: Set<string>,
): boolean {
	return vault.mounted !== false || primaryPaths.has(path);
}

function mountedVaultPath(
	vault: VaultOption,
	primaryPaths: Set<string>,
): string | null {
	const path = workspacePathOrEmpty(vault.path);
	if (!path) return null;
	if (vault.available === false) return null;
	return isMountedVault(vault, path, primaryPaths) ? path : null;
}

function shouldReloadEmptyResult(
	entries: VaultEntry[],
	options: EmptyResultReloadOptions,
): boolean {
	return (
		entries.length === 0 &&
		options.reloadIfEmpty === true &&
		!options.forceReload &&
		isTauri()
	);
}

function shouldAddFallbackVault(
	byPath: Map<string, VaultOption>,
	fallbackPath: string,
	includeFallbackVault: boolean,
): boolean {
	if (!includeFallbackVault || !fallbackPath) return false;
	return !byPath.has(fallbackPath);
}

function loadWorkspaceEntriesWithCommand(
	vault: VaultOption,
	command: "list_vault" | "reload_vault",
	defaultWorkspacePath?: string | null,
): Promise<VaultEntry[]> {
	const workspace = workspaceIdentityFromVault(vault, { defaultWorkspacePath });
	const backend = createVaultBackend(vault.path);
	const loader =
		command === "reload_vault" ? backend.files.reload : backend.files.list;
	return loader().then((entries) =>
		normalizeVaultEntries(entries, vault.path, workspace),
	);
}

export function loadWorkspaceEntries(
	vault: VaultOption,
	defaultWorkspacePath?: string | null,
	options: WorkspaceEntryLoadOptions = {},
): Promise<VaultEntry[]> {
	const command =
		options.forceReload && isTauri() ? "reload_vault" : "list_vault";
	return loadWorkspaceEntriesWithCommand(
		vault,
		command,
		defaultWorkspacePath,
	).then((entries) =>
		shouldReloadEmptyResult(entries, options)
			? loadWorkspaceEntriesWithCommand(
					vault,
					"reload_vault",
					defaultWorkspacePath,
				)
			: entries,
	);
}

function uniqueMountedVaults({
	defaultWorkspacePath,
	vaultPath,
	vaults = [],
	includeFallbackVault = true,
}: MountedVaultEntriesOptions): VaultOption[] {
	const byPath = new Map<string, VaultOption>();
	const primaryPaths = new Set(
		uniqueNonBlankWorkspacePaths([vaultPath, defaultWorkspacePath]),
	);
	for (const vault of vaults) {
		const path = mountedVaultPath(vault, primaryPaths);
		if (!path) continue;
		byPath.set(path, { ...vault, path });
	}
	const fallbackPath = workspacePathOrEmpty(vaultPath);
	if (shouldAddFallbackVault(byPath, fallbackPath, includeFallbackVault)) {
		byPath.set(fallbackPath, {
			label: fallbackPath.split("/").filter(Boolean).pop() || "Workspace",
			path: fallbackPath,
			mounted: true,
			available: true,
		});
	}
	return [...byPath.values()];
}

function loadMountedVaultEntries(
	options: MountedVaultEntriesOptions,
): Promise<VaultEntry[]> {
	const mountedVaults = uniqueMountedVaults(options);
	if (mountedVaults.length <= 1) {
		const onlyVault = mountedVaults[0];
		return onlyVault
			? loadWorkspaceEntries(onlyVault, options.defaultWorkspacePath, {
					forceReload: options.forceReload,
					reloadIfEmpty: options.reloadIfEmpty,
				})
			: loadVaultEntries({
					vaultPath: options.vaultPath,
					reloadIfEmpty: options.reloadIfEmpty,
				});
	}
	return Promise.all(
		mountedVaults.map((vault) =>
			loadWorkspaceEntries(vault, options.defaultWorkspacePath, {
				forceReload: options.forceReload,
				reloadIfEmpty: options.reloadIfEmpty,
			}),
		),
	).then((groups) => groups.flat());
}

function attachFolderRootPath(
	folders: FolderNode[],
	rootPath: string,
): FolderNode[] {
	return folders.map((folder) => ({
		...folder,
		rootPath,
		children: attachFolderRootPath(folder.children, rootPath),
	}));
}

function desktopFolderTree(
	vaultPath: string,
	folders: FolderNode[],
): FolderNode[] {
	if (!isTauri()) return folders;
	const rootPath = vaultPath.trim().replace(/[\\/]+$/g, "");
	const rootName = rootPath.split(/[\\/]/).filter(Boolean).pop() ?? "";
	return [
		{
			name: rootName,
			path: "",
			rootPath: vaultPath,
			children: attachFolderRootPath(folders, vaultPath),
		},
	];
}

function attachViewRootPath(
	views: ViewFile[],
	vault: VaultOption,
	defaultWorkspacePath?: string | null,
): ViewFile[] {
	const workspace = workspaceIdentityFromVault(vault, { defaultWorkspacePath });
	return views.map((view) => ({
		...view,
		rootPath: vault.path,
		workspace,
	}));
}

function loadVaultEntries({
	vaultPath,
	forceReload = true,
	reloadIfEmpty = false,
}: VaultEntriesOptions): Promise<VaultEntry[]> {
	const command = forceReload && isTauri() ? "reload_vault" : "list_vault";
	return loadVaultEntriesWithCommand({ vaultPath, command }).then((entries) =>
		shouldReloadEmptyResult(entries, { forceReload, reloadIfEmpty })
			? loadVaultEntriesWithCommand({ vaultPath, command: "reload_vault" })
			: entries,
	);
}

export function reloadVaultEntries({
	vaultPath,
	vaults,
	defaultWorkspacePath,
}: MountedVaultEntriesOptions): Promise<VaultEntry[]> {
	if (vaults?.length)
		return loadMountedVaultEntries({
			vaultPath,
			vaults,
			defaultWorkspacePath,
			forceReload: true,
		});
	return loadVaultEntriesWithCommand({ vaultPath, command: "reload_vault" });
}

export function loadVaultFolders({
	vaultPath,
}: VaultPathOptions): Promise<FolderNode[]> {
	const backend = createVaultBackend(vaultPath);
	return backend.chrome.listFolders();
}

export async function loadMountedVaultFolders(
	options: MountedVaultFoldersOptions,
): Promise<FolderNode[]> {
	const mountedVaults = uniqueMountedVaults(options);
	if (mountedVaults.length === 0) return [];
	if (mountedVaults.length === 1) {
		const [vault] = mountedVaults;
		if (vault.path === options.vaultPath) {
			const folders = await loadVaultFolders({ vaultPath: vault.path });
			return desktopFolderTree(vault.path, folders ?? []);
		}

		const identity = workspaceIdentityFromVault(vault, {
			defaultWorkspacePath: options.defaultWorkspacePath,
		});
		const children = await loadVaultFolders({ vaultPath: vault.path })
			.then((folders) => attachFolderRootPath(folders ?? [], vault.path))
			.catch(() => [] as FolderNode[]);
		return [
			{
				name: identity.label,
				path: "",
				rootPath: vault.path,
				children,
			},
		];
	}

	const folderGroups = await Promise.all(
		mountedVaults.map(async (vault) => {
			const identity = workspaceIdentityFromVault(vault, {
				defaultWorkspacePath: options.defaultWorkspacePath,
			});
			const children = await loadVaultFolders({ vaultPath: vault.path })
				.then((folders) => attachFolderRootPath(folders ?? [], vault.path))
				.catch(() => [] as FolderNode[]);
			return {
				name: identity.label,
				path: "",
				rootPath: vault.path,
				children,
			};
		}),
	);

	return folderGroups;
}

export function loadVaultViews({
	vaultPath,
}: VaultPathOptions): Promise<ViewFile[]> {
	const backend = createVaultBackend(vaultPath);
	return backend.chrome
		.listViews()
		.then(normalizeViewFiles)
		.then((views) => withBaseViews(backend.chrome, views));
}

export async function loadMountedVaultViews(
	options: MountedVaultViewsOptions,
): Promise<ViewFile[]> {
	const mountedVaults = uniqueMountedVaults(options);
	if (mountedVaults.length === 0) return [];
	if (
		mountedVaults.length === 1 &&
		mountedVaults[0].path === options.vaultPath
	) {
		return loadVaultViews({ vaultPath: options.vaultPath });
	}

	const viewGroups = await Promise.all(
		mountedVaults.map(async (vault) => {
			const views = await loadVaultViews({ vaultPath: vault.path }).catch(
				() => [] as ViewFile[],
			);
			return attachViewRootPath(
				views ?? [],
				vault,
				options.defaultWorkspacePath,
			);
		}),
	);
	return viewGroups.flat();
}

export async function loadVaultData({
	vaultPath,
	vaults,
	defaultWorkspacePath,
	forceReload,
	reloadIfEmpty,
}: MountedVaultEntriesOptions): Promise<LoadedVaultData> {
	if (!isTauri())
		console.info("[mock] Using mock Tauri data for browser testing");
	const entries = vaults?.length
		? await loadMountedVaultEntries({
				vaultPath,
				vaults,
				defaultWorkspacePath,
				forceReload,
				reloadIfEmpty,
			})
		: await loadVaultEntries({ vaultPath, forceReload, reloadIfEmpty });
	return { entries };
}

async function loadScannedStartupData(
	options: MountedVaultEntriesOptions,
): Promise<LoadedStartupVaultData> {
	const { entries } = await loadVaultData(options);
	return { entries, reconciliation: null, source: "scan" };
}

async function loadSnapshotStartupData(
	options: MountedVaultEntriesOptions,
	snapshot: VaultEntry[],
): Promise<LoadedStartupVaultData> {
	const activeVault = options.vaults?.find(
		(vault) => vault.path === options.vaultPath,
	);
	const workspace = activeVault
		? workspaceIdentityFromVault(activeVault, {
				defaultWorkspacePath: options.defaultWorkspacePath,
			})
		: undefined;
	const entries = normalizeVaultEntries(snapshot, options.vaultPath, workspace);
	const reconciliation = activeVault
		? loadWorkspaceEntries(activeVault, options.defaultWorkspacePath)
		: loadVaultEntries({ vaultPath: options.vaultPath, forceReload: false });
	return { entries, reconciliation, source: "snapshot" };
}

export async function loadStartupVaultData(
	options: MountedVaultEntriesOptions,
): Promise<LoadedStartupVaultData> {
	if (!isTauri() || options.forceReload) return loadScannedStartupData(options);

	const backend = createVaultBackend(options.vaultPath);
	const snapshot = backend.snapshot ? await backend.snapshot() : null;
	if (snapshot == null) return loadScannedStartupData(options);
	return loadSnapshotStartupData(options, snapshot);
}

async function loadVaultViewsForOptions(
	options: MountedVaultEntriesOptions,
): Promise<ViewFile[]> {
	if (options.vaults?.length) {
		return loadMountedVaultViews(options);
	}
	return loadVaultViews({ vaultPath: options.vaultPath });
}

async function loadListOrEmpty<T>(loader: () => Promise<T[]>): Promise<T[]> {
	return loader().catch(() => []);
}

export async function loadVaultChrome(
	options: MountedVaultEntriesOptions,
): Promise<LoadedVaultChrome> {
	const [folders, views] = await Promise.all([
		loadListOrEmpty<FolderNode>(() =>
			loadVaultFolders({ vaultPath: options.vaultPath }),
		),
		loadListOrEmpty(() => loadVaultViewsForOptions(options)),
	]);
	return {
		folders: desktopFolderTree(options.vaultPath, folders ?? []),
		views: views ?? [],
	};
}

export async function commitWithPush({
	vaultPath,
	message,
}: CommitWithPushOptions): Promise<GitPushResult> {
	if (!isTauri()) {
		await mockInvoke<string>("git_commit", { message });
		return mockInvoke<GitPushResult>("git_push", {});
	}
	await invoke<string>("git_commit", { vaultPath, message });
	return invoke<GitPushResult>("git_push", { vaultPath });
}
