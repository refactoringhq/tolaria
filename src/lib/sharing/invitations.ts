import {
	isShareInvitation,
	type SeatQuote,
	type ShareInvitation,
	seatQuoteOf,
} from "./invitationRecords";
import {
	isInvitee,
	isOutgoingShare,
	isSharedRole,
	isVaultId,
} from "./shareListGuards";
import { isNotePath, isRecord } from "./shareRecords";
import {
	callShareApi,
	type Invitee,
	type OutgoingShare,
	ShareApiError,
} from "./sharesApi";
import type { SharedRole } from "./vaultAccess";

/**
 * Inviting people to the own vault (TOL-638), on the page's own origin. Someone with an account gets
 * a single note at once. Everything else is an invitation: it is emailed, works for two weeks and
 * has to be accepted. Another member of the whole vault is only invited once the owner has agreed to
 * the price of a seat, which is charged when they accept.
 */

const SHARES = "/api/shares";

export interface InviteRequest {
	vaultId: string;
	invitee: Invitee;
	role: SharedRole;
	/** The note to share; null shares the whole vault. */
	path: string | null;
	/** What the note is called now: the email and the invited person's list say it. */
	title: string;
	/** The owner agreed to the price of the seat. */
	confirmSeat?: boolean;
}

/** What came of it; `sent` says whether the person was emailed. */
export type InviteOutcome =
	| { kind: "shared"; share: OutgoingShare; sent: boolean }
	| { kind: "invited"; invitation: ShareInvitation; sent: boolean }
	| { kind: "seat"; quote: SeatQuote };

interface Answer {
	share?: unknown;
	invitation?: unknown;
	sent?: unknown;
}

function isInviteRequest({
	vaultId,
	invitee,
	role,
	path,
}: InviteRequest): boolean {
	const pathOk = path === null || isNotePath(path);
	return (
		pathOk && isVaultId(vaultId) && isInvitee(invitee) && isSharedRole(role)
	);
}

/** What is shared; the whole vault has no path and keeps its own name. */
function noteFields({ path, title }: Pick<InviteRequest, "path" | "title">) {
	if (path === null) return {};
	return title === "" ? { path } : { path, title };
}

function outcomeOf({ share, invitation, sent }: Answer): InviteOutcome {
	if (isOutgoingShare(share))
		return { kind: "shared", share, sent: sent === true };
	if (isShareInvitation(invitation))
		return { kind: "invited", invitation, sent: sent === true };
	throw new ShareApiError("failed");
}

/** The price the owner has to agree to first; any other failure stays one. */
function askedPrice(error: unknown): InviteOutcome {
	if (
		!(error instanceof ShareApiError) ||
		error.code !== "seat_confirmation_required"
	)
		throw error;
	const quote = isRecord(error.answer) ? seatQuoteOf(error.answer.seat) : null;
	if (!quote) throw new ShareApiError("failed");
	return { kind: "seat", quote };
}

/** Shares a note or the whole vault with someone, or invites them to it. */
export function sendInvitation(request: InviteRequest): Promise<InviteOutcome> {
	if (!isInviteRequest(request))
		return Promise.reject(new ShareApiError("invalid_request"));
	const { vaultId, invitee, role, confirmSeat } = request;
	const seat = confirmSeat ? { confirmSeat } : {};
	const body = JSON.stringify({
		...invitee,
		role,
		vaultId,
		...noteFields(request),
		...seat,
	});
	return callShareApi<Answer>(SHARES, { method: "POST", body }).then(
		outcomeOf,
		askedPrice,
	);
}

function addressOf(id: string): string {
	return `${SHARES}/invitations/${encodeURIComponent(id)}`;
}

function invitationOf({ invitation }: Answer): ShareInvitation {
	if (!isShareInvitation(invitation)) throw new ShareApiError("failed");
	return invitation;
}

/** Changes what an invitation offers. */
export function changeInvitationRole({
	id,
	role,
}: Pick<ShareInvitation, "id" | "role">): Promise<ShareInvitation> {
	const body = JSON.stringify({ role });
	return callShareApi<Answer>(addressOf(id), { method: "PATCH", body }).then(
		invitationOf,
	);
}

/** Gives an invitation another two weeks and emails it again, when it is for an email address. */
export function renewInvitation(
	id: string,
): Promise<{ invitation: ShareInvitation; sent: boolean }> {
	return callShareApi<Answer>(`${addressOf(id)}/send`, { method: "POST" }).then(
		(answer) => ({
			invitation: invitationOf(answer),
			sent: answer.sent === true,
		}),
	);
}

/** Takes an invitation back: neither of its links works any more. */
export function cancelInvitation(id: string): Promise<void> {
	return callShareApi<unknown>(addressOf(id), { method: "DELETE" }).then(
		() => undefined,
	);
}
