import { invoke } from "@tauri-apps/api/core";
import type { RemoteAttachments } from "../../../packages/collab-client/src/remoteAttachments";
import {
	createRemoteAttachments,
	createRemoteVaultBackend,
	type RemoteOptions,
} from "../../../packages/collab-client/src/remoteVaultBackend";
import { isTauri, mockInvoke } from "../../mock-tauri";
import { accountFetch } from "../account/accountFetch";
import { withOfflineEdits } from "../offline/offlineEditBackend";
import { showsOthersVault } from "../sharing/sharedVaultLocation";
import { createCommandVaultBackend } from "./commandVaultBackend";
import { type RemoteVaultConfig, remoteVaultConfig } from "./remoteConfig";
import { withSharedNotes } from "./sharedNotesBackend";
import type { VaultBackend } from "./types";

export type {
	CommandDialect,
	CommandInvoker,
	CommandVaultBackendOptions,
} from "./commandVaultBackend";
export { createCommandVaultBackend } from "./commandVaultBackend";
export { contentRevision } from "./contentRevision";
export * from "./types";
export { type RemoteVaultConfig, remoteVaultConfig };

/** True in the web build when a Tolaria remote serves the vault. */
export function hasRemoteVault(): boolean {
	return !isTauri() && remoteVaultConfig() !== null;
}

/** The configured remote for its clients, which ask it in the person's name; null without one. */
export function remoteVaultOptions(): RemoteOptions | null {
	const config = hasRemoteVault() ? remoteVaultConfig() : null;
	return config && { ...config, fetch: accountFetch };
}

/** Image uploads, reads and imports of the configured remote; null without one. */
export function createRemoteAttachmentClient(): RemoteAttachments | null {
	const remote = remoteVaultOptions();
	return remote && createRemoteAttachments(remote);
}

/** The desktop path: Tauri commands backed by the Rust vault crate. */
export function createTauriVaultBackend(vaultPath?: string): VaultBackend {
	return createCommandVaultBackend({ dialect: "tauri", invoke, vaultPath });
}

/** The browser path: mock data, or the dev vault API when it is running. */
export function createMockVaultBackend(vaultPath?: string): VaultBackend {
	return createCommandVaultBackend({
		dialect: "mock",
		invoke: mockInvoke,
		vaultPath,
	});
}

/** The Tolaria remote; in someone else's vault, only as far as it was shared (TOL-637). */
function createWebVaultBackend(options: RemoteOptions): VaultBackend {
	const remote = createRemoteVaultBackend(options);
	return showsOthersVault() ? withSharedNotes(remote) : remote;
}

/**
 * Picks the backend for the current runtime. When a remote server is configured
 * (TOLARIA_REMOTE_URL and TOLARIA_REMOTE_TOKEN on window), uses the remote backend, read
 * through the offline outbox (TOL-422). Otherwise falls back to Tauri (desktop) or mock
 * (browser).
 */
export function createVaultBackend(vaultPath?: string): VaultBackend {
	if (isTauri()) return createTauriVaultBackend(vaultPath);

	const remote = remoteVaultOptions();
	if (remote) return withOfflineEdits(createWebVaultBackend(remote));

	return createMockVaultBackend(vaultPath);
}
