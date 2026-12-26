import { File, Paths } from "expo-file-system";
import { optionalNativeWorkspaceAccessModule } from "../nativeWorkspaceAccess";
import {
	recoverNativeWorkspaceText,
	writeNativeWorkspaceText,
} from "../workspaceTextRecovery";
import type { ManagedGitVaultCatalog } from "./managedGitVaults";

// Match stableVaultConfigName at the boundary before Documents. The Swift
// client can then append a known relative root even if iOS moved the app.
function homePrefix(documents: string) {
	if (!documents.startsWith("file:///") || !documents.endsWith("/Documents/"))
		return null;
	const home = documents.slice(0, -"Documents/".length);
	let prefix = 2_166_136_261;
	for (let index = 0; index < home.length; index += 1) {
		prefix = Math.imul(prefix ^ home.charCodeAt(index), 16_777_619);
	}
	return prefix >>> 0;
}

function settingsRoots(catalog: ManagedGitVaultCatalog) {
	const git = catalog.vaults.map(({ id }) => ({
		id,
		relative: `Documents/Git Vaults/${id}`,
	}));
	const local = (catalog.localVaults ?? []).map(({ id, directory }) => ({
		id,
		relative: `Documents/${directory}`,
	}));
	return [...git, ...local];
}

async function recordRoots(catalog: ManagedGitVaultCatalog) {
	const bridge = optionalNativeWorkspaceAccessModule();
	if (!bridge) return;
	const prefix = homePrefix(Paths.document.uri);
	if (prefix === null) return;
	const roots = settingsRoots(catalog);
	const file = new File(
		Paths.document,
		".tolaria-mobile-config/list-settings-homes-v1",
		`${prefix}.json`,
	);
	const folder = file.parentDirectory.uri;
	recoverNativeWorkspaceText(folder, bridge);
	if (roots.length === 0 && !file.exists) return;
	const content = JSON.stringify({ prefix, roots });
	if (file.exists && file.textSync() === content) return;
	file.parentDirectory.create({ idempotent: true, intermediates: false });
	await writeNativeWorkspaceText(folder, file.name, content, bridge);
}

/** The Apple workspace bridge writes a separate record per installation.
 * No preference values, labels, remote URLs or absolute paths are retained.
 */
export async function rememberVaultSettingsOrigin(
	catalog: ManagedGitVaultCatalog,
) {
	try {
		await recordRoots(catalog);
	} catch {
		// A later catalog read retries. A migration failure cannot invalidate
		// a published catalog or cause fallback to an older vault selection.
	}
}
