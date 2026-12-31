import {
	FolderOpenFailure,
	folderOpenStep,
	isFolderPickerCancellation,
} from "./folderOpenFailure";
import { mobileWorkspaceAlias } from "./mobileWorkspaceAlias";
import type { NativeWorkspaceIndex } from "./nativeWorkspaceAccess";
import {
	importNativeWorkspace,
	type NativeWorkspaceAccessModule,
	optionalNativeWorkspaceAccessModule,
	pickAndImportNativeWorkspace,
	restoreNativeWorkspace,
} from "./nativeWorkspaceAccess";

export type NativeWorkspaceSelection = {
	selectedNoteId?: string;
	index?: NativeWorkspaceIndex;
	catalogVaultId?: string | null;
	vaultAlias: string | null;
	vaultLabel: string;
	vaultRootUri: string;
};

type PickedWorkspaceDirectory = {
	index?: NativeWorkspaceIndex;
	name?: string | null;
	uri?: string | null;
};

type WorkspaceDirectoryPicker = (
	initialUri?: string,
) => Promise<PickedWorkspaceDirectory>;
type WorkspaceDirectoryHandle = {
	uri: string;
	parentDirectory: WorkspaceDirectoryHandle;
	create: (options: { idempotent: boolean; intermediates: boolean }) => void;
	copy: (destination: WorkspaceDirectoryHandle) => Promise<void>;
	delete: () => void;
};
type ExpoFileSystemPickerModule = {
	Directory: {
		new (
			...uris: (string | WorkspaceDirectoryHandle)[]
		): WorkspaceDirectoryHandle;
		pickDirectoryAsync: WorkspaceDirectoryPicker;
	};
	Paths: { document: WorkspaceDirectoryHandle };
};
type ExpoCryptoModule = { randomUUID: () => string };
type SafWorkspaceImportDestination = { uri: string; remove: () => void };
type SafWorkspaceImportDependencies = {
	createDestination: (name: string) => SafWorkspaceImportDestination;
	copyDirectory: (sourceUri: string, destinationUri: string) => Promise<void>;
	createId: () => string;
};
type SafWorkspaceDirectoryImporter = (
	picked: NativeWorkspaceSelection,
) => Promise<PickedWorkspaceDirectory>;

declare function require(
	moduleName: "expo-file-system",
): ExpoFileSystemPickerModule;
declare function require(moduleName: "expo-crypto"): ExpoCryptoModule;

let expoFileSystemModule: ExpoFileSystemPickerModule | null = null;

export async function pickNativeWorkspaceDirectory(
	initialUri?: string | null,
	module: NativeWorkspaceAccessModule | null = optionalNativeWorkspaceAccessModule(),
): Promise<NativeWorkspaceSelection | null> {
	return pickNativeWorkspaceDirectoryWithDependencies(
		expoFileSystem().Directory.pickDirectoryAsync,
		module,
		initialUri,
	);
}

export async function pickNativeWorkspaceDirectoryWithDependencies(
	pickDirectory: WorkspaceDirectoryPicker,
	module: NativeWorkspaceAccessModule | null,
	initialUri?: string | null,
	importSafDirectory: SafWorkspaceDirectoryImporter = importSafWorkspaceDirectory,
): Promise<NativeWorkspaceSelection | null> {
	if (module?.pickAndImportWorkspace) {
		return pickAndImportWorkspaceWithNativePicker(module);
	}
	return pickWorkspaceWithDirectoryPicker(
		pickDirectory,
		module,
		initialUri,
		importSafDirectory,
	);
}

async function pickAndImportWorkspaceWithNativePicker(
	module: NativeWorkspaceAccessModule,
): Promise<NativeWorkspaceSelection | null> {
	const imported = await folderOpenStep("import", () =>
		pickAndImportNativeWorkspace(module),
	);
	return imported
		? nativeWorkspaceSelectionFromDirectory({
				index: imported.index,
				name: imported.label,
				uri: imported.uri,
			})
		: null;
}

async function pickWorkspaceWithDirectoryPicker(
	pickDirectory: WorkspaceDirectoryPicker,
	module: NativeWorkspaceAccessModule | null,
	initialUri: string | null | undefined,
	importSafDirectory: SafWorkspaceDirectoryImporter,
): Promise<NativeWorkspaceSelection | null> {
	const picked = await pickNativeWorkspaceDirectoryWithPicker(
		pickDirectory,
		initialUri ?? undefined,
	);
	if (!picked) return null;
	if (!module)
		return openPickedWorkspaceWithoutNativeBridge(picked, importSafDirectory);
	return importPickedWorkspaceWithNativeBridge(picked, module);
}

async function openPickedWorkspaceWithoutNativeBridge(
	picked: NativeWorkspaceSelection,
	importSafDirectory: SafWorkspaceDirectoryImporter,
): Promise<NativeWorkspaceSelection> {
	if (!picked.vaultRootUri.startsWith("content://")) return picked;
	const imported = await folderOpenStep("import", () =>
		importSafDirectory(picked),
	);
	const selection = nativeWorkspaceSelectionFromDirectory(imported);
	if (!selection)
		throw new FolderOpenFailure("import", new Error("workspaceImportFailed"));
	return selection;
}

async function importPickedWorkspaceWithNativeBridge(
	picked: NativeWorkspaceSelection,
	module: NativeWorkspaceAccessModule,
): Promise<NativeWorkspaceSelection> {
	const imported = await folderOpenStep("import", () =>
		importNativeWorkspace(picked.vaultRootUri, module),
	);
	if (!imported)
		throw new FolderOpenFailure("import", new Error("workspaceImportFailed"));
	const selection = nativeWorkspaceSelectionFromDirectory({
		index: imported.index,
		name: imported.label,
		uri: imported.uri,
	});
	if (!selection)
		throw new FolderOpenFailure("import", new Error("workspaceImportFailed"));
	return selection;
}

export async function importSafWorkspaceDirectory(
	picked: PickedWorkspaceDirectory,
	dependencies: SafWorkspaceImportDependencies = safWorkspaceImportDependencies(),
): Promise<PickedWorkspaceDirectory> {
	const sourceUri = picked.uri?.trim();
	if (!sourceUri?.startsWith("content://"))
		throw new Error("workspaceImportInvalidUri");

	const destination = dependencies.createDestination(
		`Local Vaults/local-${dependencies.createId()}`,
	);
	try {
		await dependencies.copyDirectory(sourceUri, destination.uri);
	} catch (failure) {
		try {
			destination.remove();
		} catch {
			/* Best-effort cleanup after a partial provider copy. */
		}
		throw failure;
	}
	return { name: picked.name, uri: destination.uri };
}

export async function restoreNativeWorkspaceDirectory(
	module?: NativeWorkspaceAccessModule | null,
): Promise<NativeWorkspaceSelection | null> {
	const restored = await restoreNativeWorkspace(module);
	return restored
		? nativeWorkspaceSelectionFromDirectory({
				index: restored.index,
				name: restored.label,
				uri: restored.uri,
			})
		: null;
}

export async function pickNativeWorkspaceDirectoryWithPicker(
	pickDirectory: WorkspaceDirectoryPicker,
	initialUri?: string,
): Promise<NativeWorkspaceSelection | null> {
	try {
		const selection = nativeWorkspaceSelectionFromDirectory(
			await pickDirectory(initialUri),
		);
		if (!selection) throw new Error("folderSelectionInvalid");
		return selection;
	} catch (failure) {
		if (isFolderPickerCancellation(failure)) return null;
		throw new FolderOpenFailure("picker", failure);
	}
}

export function nativeWorkspaceSelectionFromDirectory(
	directory: PickedWorkspaceDirectory,
): NativeWorkspaceSelection | null {
	const vaultRootUri = directory.uri?.trim();
	if (!vaultRootUri) return null;

	const vaultLabel =
		directory.name?.trim() || fallbackWorkspaceLabel(vaultRootUri);
	return {
		...(directory.index ? { index: directory.index } : {}),
		vaultAlias: mobileWorkspaceAlias({ label: vaultLabel, path: vaultRootUri }),
		vaultLabel,
		vaultRootUri,
	};
}

function expoFileSystem(): ExpoFileSystemPickerModule {
	expoFileSystemModule ??= require("expo-file-system");
	return expoFileSystemModule;
}

function safWorkspaceImportDependencies(): SafWorkspaceImportDependencies {
	const { Directory, Paths } = expoFileSystem();
	return {
		createDestination: (relativePath) => {
			const directory = new Directory(Paths.document, relativePath);
			directory.parentDirectory.create({
				idempotent: true,
				intermediates: true,
			});
			return { uri: directory.uri, remove: () => directory.delete() };
		},
		copyDirectory: (sourceUri, destinationUri) =>
			new Directory(sourceUri).copy(new Directory(destinationUri)),
		createId: () => require("expo-crypto").randomUUID(),
	};
}

function fallbackWorkspaceLabel(uri: string) {
	const segment = uri.replace(/\/+$/u, "").split("/").filter(Boolean).at(-1);
	if (!segment) return "Tolaria Vault";

	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}
