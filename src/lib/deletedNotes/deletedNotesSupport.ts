import {
	hasCapability,
	ROUTES,
	type VaultResponse,
} from "../../../packages/protocol/src/index";
import { accountFetch } from "../account/accountFetch";
import {
	AFTER_STARTUP_MS,
	askNothing,
	keepFresh,
	listenersOf,
} from "../account/freshness";
import { remoteVaultConfig } from "../vaultBackend/remoteConfig";

/**
 * Whether the server of this page's vault can bring deleted notes back (TOL-642), as it says
 * itself. Until it has said so, deleting is final here as on the desktop.
 */
let keeps: boolean | null = null;
let reading: Promise<void> | null = null;
const listeners = listenersOf(() =>
	remoteVaultConfig() && !keeps
		? keepFresh(askDeletedNotesSupport, AFTER_STARTUP_MS)
		: askNothing(),
);

function announces(vault: Partial<VaultResponse> | null): boolean {
	const capabilities = vault?.capabilities;
	if (!Array.isArray(capabilities)) return false;
	return hasCapability({ capabilities }, "history.deleted");
}

async function read(): Promise<void> {
	const remote = remoteVaultConfig();
	if (!remote) return;
	const response = await accountFetch(`${remote.baseUrl}${ROUTES.vault}`, {
		headers: { authorization: `Bearer ${remote.token}` },
		cache: "no-store",
	});
	if (!response.ok) return;
	const next = announces(await response.json().catch(() => null));
	if (next === keeps) return;
	keeps = next;
	listeners.notify();
}

/** False while it isn't known. */
export function keepsDeletedNotes(): boolean {
	return keeps === true;
}

/** Asks unless the server has said yes already, one read at a time. A failed read is no answer. */
export async function askDeletedNotesSupport(): Promise<boolean> {
	if (keeps) return true;
	reading ??= read()
		.catch(() => undefined)
		.finally(() => {
			reading = null;
		});
	await reading;
	return keepsDeletedNotes();
}

export const subscribeDeletedNotesSupport = listeners.subscribe;

/** Tests only. */
export function resetDeletedNotesSupportForTests(): void {
	keeps = null;
	reading = null;
}
