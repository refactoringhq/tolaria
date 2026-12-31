import { parseWebRoute } from "../../utils/webRoute";
import { openPage } from "../account/accountPages";
import { hasNoVault } from "../account/accountStore";
import { currentSharedVaultId } from "./sharedVaultLocation";
import {
	type IncomingShare,
	isWholeVault,
	revokeShare,
	ShareApiError,
	type ShareErrorCode,
} from "./sharesApi";
import { trackShareLeft } from "./sharingAnalytics";
import { forgetIncomingShare, getSharing } from "./sharingStore";

/**
 * Giving up what somebody else shared (TOL-675). Menus all over the page lead to the question,
 * which `LeaveShareDialog` asks in one place.
 */
export interface LeavingQuestion {
	share: IncomingShare;
	/** What it is called where the person was. */
	title: string;
	open: boolean;
	/** Also while the browser is on its way to another page. */
	busy: boolean;
	failure: ShareErrorCode | null;
}

let question: LeavingQuestion | null = null;
const listeners = new Set<() => void>();

/** The question on screen, or the last one there was. */
export function leavingShare(): LeavingQuestion | null {
	return question;
}

export function isLeavingShare(): boolean {
	return question?.open ?? false;
}

export function subscribeLeavingShare(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

function publish(next: LeavingQuestion | null): void {
	question = next;
	for (const listener of listeners) listener();
}

export function askToLeave(share: IncomingShare, title: string): void {
	publish({ share, title, open: true, busy: false, failure: null });
}

/** Keeps the words, which are still on screen while the dialog closes. */
function close(asked: LeavingQuestion): void {
	publish({ ...asked, open: false, busy: false });
}

/** What was sent can't be called back. */
export function stopLeaving(): void {
	if (question && !question.busy) close(question);
}

/** What this page shows goes with the share, so the page has to go, too. */
function isShownHere(share: IncomingShare): boolean {
	if (share.vaultId !== currentSharedVaultId()) return false;
	const left = getSharing().incoming.filter(
		({ id, vaultId }) => id !== share.id && vaultId === share.vaultId,
	);
	if (isWholeVault(share) || left.length === 0) return true;
	const { note } = parseWebRoute(window.location.search);
	return share.scope === note && !left.some(isWholeVault);
}

/** Why it didn't work; null also for what its owner has ended meanwhile. */
async function giveUp({ id }: IncomingShare): Promise<ShareErrorCode | null> {
	try {
		await revokeShare(id);
		return null;
	} catch (error) {
		const code = error instanceof ShareApiError ? error.code : "failed";
		return code === "not_found" ? null : code;
	}
}

/** The person said yes. Nothing on screen may say that somebody else took it from them. */
export async function leaveShare(): Promise<void> {
	if (!question || question.busy) return;
	const asked = question;
	const { share } = asked;
	// Read before the server ends the connection and the note closes.
	const shownHere = isShownHere(share);
	publish({ ...asked, busy: true, failure: null });
	const failure = await giveUp(share);
	if (failure) {
		publish({ ...asked, busy: false, failure });
		return;
	}
	trackShareLeft(isWholeVault(share) ? "vault" : "note");
	if (shownHere) {
		openPage(hasNoVault() ? "/shared" : "/");
		return;
	}
	forgetIncomingShare(share.id);
	close(asked);
}

/** Tests only. */
export function resetLeavingShareForTests(): void {
	question = null;
	listeners.clear();
}
