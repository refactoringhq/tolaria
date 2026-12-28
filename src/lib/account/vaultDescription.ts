import { ROUTES } from "../../../packages/protocol/src/index";
import {
	currentLinkToken,
	currentSharedVaultId,
	currentVaultBasePath,
} from "../sharing/sharedVaultLocation";
import { remoteVaultConfig } from "../vaultBackend/remoteConfig";
import { readLinkDescription, readVaultDescription } from "./accountApi";
import { accountFetch } from "./accountFetch";
import { vaultDescriptionOf } from "./accountGuards";
import { rememberedVault, rememberVault } from "./accountMemory";
import type { VaultDescription } from "./accountTypes";
import {
	AFTER_STARTUP_MS,
	askNothing,
	keepFresh,
	listenersOf,
} from "./freshness";
import { isHostedFront } from "./hostedFront";

/**
 * The vault this page is open on, as its server names it (TOL-634): someone else's with its
 * owner, or the only one of a server without accounts. A public link names its note in the
 * vault's place (TOL-637). The own vault of an account is in `accountStore`.
 */
let description: VaultDescription | null | undefined;
let reading: Promise<void> | null = null;
const listeners = listenersOf(() =>
	remoteVaultConfig()
		? keepFresh(
				refreshVaultDescription,
				getVaultDescription() ? AFTER_STARTUP_MS : 0,
			)
		: askNothing(),
);

function vaultPath(): string {
	return currentVaultBasePath() || "/";
}

/** Any vault server says its vault's name (`GET /v1/vault`), but not whose it is. */
async function readServedVault(): Promise<VaultDescription | null> {
	const remote = remoteVaultConfig();
	if (!remote) return null;
	const response = await accountFetch(`${remote.baseUrl}${ROUTES.vault}`, {
		headers: { authorization: `Bearer ${remote.token}` },
		cache: "no-store",
	});
	if (!response.ok) return null;
	return vaultDescriptionOf(await response.json().catch(() => null));
}

function readDescription(): Promise<VaultDescription | null> {
	const link = currentLinkToken();
	if (link) return readLinkDescription(link);
	const shared = isHostedFront() ? currentSharedVaultId() : null;
	return shared ? readVaultDescription(shared) : readServedVault();
}

/** Who has a link's address can open its note, so nothing about a link is kept in the browser. */
function remembered(): VaultDescription | null {
	if (!remoteVaultConfig() || currentLinkToken()) return null;
	return rememberedVault(vaultPath());
}

async function read(): Promise<void> {
	const next = await readDescription().catch(() => null);
	if (!next) return;
	description = next;
	if (!currentLinkToken()) rememberVault(vaultPath(), next);
	listeners.notify();
}

export function getVaultDescription(): VaultDescription | null {
	if (description === undefined) description = remembered();
	return description;
}

/** Asks again, one read at a time; a failed read keeps what was known. */
export function refreshVaultDescription(): Promise<void> {
	if (!remoteVaultConfig()) return Promise.resolve();
	reading ??= read().finally(() => {
		reading = null;
	});
	return reading;
}

export const subscribeVaultDescription = listeners.subscribe;

/** Tests only. */
export function resetVaultDescriptionForTests(): void {
	description = undefined;
	reading = null;
}
