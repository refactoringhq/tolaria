import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import { parseWebRoute } from "../../utils/webRoute";
import { rememberedGuest, rememberGuest } from "../account/accountMemory";
import {
	currentSharedVaultId,
	currentVaultBasePath,
	isPublicLinkPage,
} from "./sharedVaultLocation";
import {
	getVaultAccess,
	isOwnVault,
	roleOn,
	subscribeVaultAccess,
	type VaultAccessState,
} from "./vaultAccess";

/**
 * Who reads someone's notes on this page without having their vault (TOL-637): a `guest` was
 * given single notes, a `visitor` opened a public link. The page shows them these notes and no
 * trace of the others. Null for a whole vault, the own one or a shared one.
 */
export type SharedNotesReader = "guest" | "visitor";

/** What the server said last; it outlives a share that is checked again or over. */
let answer: boolean | null = null;
/** What the page starts with: the answer of the last visit, or what its address looks like. */
let guess: boolean | null = null;

function guestAsAnswered(access: VaultAccessState): boolean | null {
	if (access.kind !== "shared") return isOwnVault(access) ? false : null;
	return roleOn(access.access.grants, ACCESS_VAULT_SCOPE) === null;
}

/** Shared notes are opened by an address that names one; a shared vault's names none. */
function namesNote(): boolean {
	return parseWebRoute(window.location.search).note !== null;
}

function isGuest(): boolean {
	const known = guestAsAnswered(getVaultAccess()) ?? answer;
	if (known !== null) return known;
	guess ??= rememberedGuest(currentVaultBasePath()) ?? namesNote();
	return guess;
}

export function getSharedNotesReader(): SharedNotesReader | null {
	if (isPublicLinkPage()) return "visitor";
	return currentSharedVaultId() && isGuest() ? "guest" : null;
}

function keepAnswer(): void {
	const next = guestAsAnswered(getVaultAccess());
	if (next === null || next === answer) return;
	answer = next;
	if (currentSharedVaultId()) rememberGuest(currentVaultBasePath(), next);
}

export function subscribeSharedNotesReader(listener: () => void): () => void {
	keepAnswer();
	return subscribeVaultAccess(() => {
		keepAnswer();
		listener();
	});
}

/** Tests only. */
export function resetSharedNotesReaderForTests(): void {
	answer = null;
	guess = null;
}
