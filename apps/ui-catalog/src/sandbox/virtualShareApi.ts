import type { ShareInvitation } from "@/lib/sharing/invitationRecords";
import type { ShareLink } from "@/lib/sharing/shareRecords";
import { createSeatSummary } from "./fixtures/webFixtures.ts";
import { emitSandboxEvent } from "./sandboxBridge.ts";
import {
	jsonResponse,
	parseJsonBody,
	type VirtualRequest,
	type VirtualState,
} from "./virtualBackendState.ts";

interface SharePostPayload {
	path?: unknown;
	role?: unknown;
	title?: unknown;
	email?: unknown;
	github?: unknown;
	confirmSeat?: unknown;
}

const SEAT_QUOTE = {
	seats: 2,
	paidSeats: 1,
	amount: 1600,
	currentAmount: 800,
	amountDue: 800,
	currency: "eur",
	interval: "month",
	trialEnd: null,
};

function needsSeatQuote(
	state: VirtualState,
	scope: string,
	confirmed: unknown,
): boolean {
	return scope === "*" && state.requireSeatConfirmation && !confirmed;
}

function buildInvitation(
	state: VirtualState,
	payload: SharePostPayload,
	scope: string,
	role: "viewer" | "editor",
): ShareInvitation {
	const title =
		typeof payload.title === "string" && payload.title
			? payload.title
			: state.vaultName;
	const now = Date.now();
	return {
		id: `inv_${now}`,
		scope,
		title,
		role,
		email: typeof payload.email === "string" ? payload.email : null,
		github: typeof payload.github === "string" ? payload.github : null,
		url: "https://app.tolaria.example/invites/new-sample",
		createdAt: now,
		sentAt: now,
		expiresAt: now + 14 * 24 * 60 * 60 * 1000,
	};
}

function handleSharePost(state: VirtualState, bodyText: string): Response {
	const payload = parseJsonBody<SharePostPayload>(bodyText);
	const scope = typeof payload.path === "string" ? payload.path : "*";
	const role = payload.role === "viewer" ? "viewer" : "editor";
	emitSandboxEvent("api:invite", `${scope} (${role})`);

	if (scope !== "*" && state.guestCapReached) {
		return jsonResponse({ error: { code: "guest_limit" } }, 403);
	}
	if (needsSeatQuote(state, scope, payload.confirmSeat)) {
		return jsonResponse(
			{ error: { code: "seat_confirmation_required" }, seat: SEAT_QUOTE },
			402,
		);
	}
	const invitation = buildInvitation(state, payload, scope, role);
	state.invitations = [invitation, ...state.invitations];
	return jsonResponse({ invitation, sent: Boolean(invitation.email) }, 201);
}

function handleInvitationRoute(
	state: VirtualState,
	req: VirtualRequest,
): Response {
	const rest = req.url.pathname.slice("/api/shares/invitations/".length);
	const id = decodeURIComponent(rest.split("/")[0] ?? "");
	if (req.method === "DELETE") {
		state.invitations = state.invitations.filter((inv) => inv.id !== id);
		emitSandboxEvent("api:cancel-invite", id);
		return jsonResponse({ canceled: true });
	}
	const target = state.invitations.find((inv) => inv.id === id);
	if (!target) return jsonResponse({ error: { code: "not_found" } }, 404);
	if (req.url.pathname.endsWith("/send")) {
		emitSandboxEvent("api:resend-invite", target.email ?? target.github ?? id);
		return jsonResponse({ invitation: target, sent: true });
	}
	const patch = parseJsonBody<{ role?: "viewer" | "editor" }>(req.bodyText);
	const updated: ShareInvitation = {
		...target,
		role: patch.role ?? target.role,
	};
	state.invitations = state.invitations.map((i) => (i.id === id ? updated : i));
	emitSandboxEvent("api:change-invite-role", `${id} → ${updated.role}`);
	return jsonResponse({ invitation: updated });
}

interface LinkPayload {
	path?: string;
	title?: string;
	role?: "viewer" | "editor";
}

/** A note has one link: setting it again changes what it allows, and its address stays. */
function setLink(state: VirtualState, payload: LinkPayload): ShareLink {
	const scope = payload.path ?? "roadmap/q1-architecture.md";
	const id = `lnk_${Date.now()}`;
	const known = state.links.find((link) => link.scope === scope);
	const link: ShareLink = {
		id,
		scope,
		title: payload.title ?? null,
		url: `https://app.tolaria.example/links/${id}`,
		...known,
		role: payload.role ?? "viewer",
	};
	const others = state.links.filter((other) => other !== known);
	state.links = [...others, link];
	return link;
}

function handleLinksRoute(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const { pathname } = req.url;
	if (pathname === "/api/links" && req.method === "POST") {
		const link = setLink(state, parseJsonBody<LinkPayload>(req.bodyText));
		emitSandboxEvent("api:set-public-link", `${link.scope} (${link.role})`);
		return jsonResponse({ link });
	}
	if (pathname.startsWith("/api/links/") && req.method === "DELETE") {
		const id = decodeURIComponent(pathname.slice("/api/links/".length));
		state.links = state.links.filter((link) => link.id !== id);
		emitSandboxEvent("api:disable-public-link", id);
		return jsonResponse({ revoked: true });
	}
	return null;
}

function handleShareListOrDelete(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const { pathname } = req.url;
	if (pathname === "/api/shares/incoming" && req.method === "GET") {
		return jsonResponse({ shares: state.incoming });
	}
	if (pathname.startsWith("/api/shares/invitations/")) {
		return handleInvitationRoute(state, req);
	}
	if (pathname.startsWith("/api/shares/") && req.method === "DELETE") {
		const id = decodeURIComponent(pathname.slice("/api/shares/".length));
		state.shares = state.shares.filter((share) => share.id !== id);
		state.incoming = state.incoming.filter((share) => share.id !== id);
		emitSandboxEvent("api:revoke-share", id);
		return jsonResponse({ revoked: true });
	}
	return handleLinksRoute(state, req);
}

/** Sharing a note and turning its link on need the vault's server. */
const ASKS_VAULT = new Set(["POST /api/shares", "POST /api/links"]);

function whileVaultIsAway(
	{ vaultAway }: VirtualState,
	{ method, url }: VirtualRequest,
): Response | null {
	if (!vaultAway || !ASKS_VAULT.has(`${method} ${url.pathname}`)) return null;
	return jsonResponse({ error: { code: "vault_unreachable" } }, 503);
}

export function handleShareApi(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	return whileVaultIsAway(state, req) ?? answerShareApi(state, req);
}

function answerShareApi(
	state: VirtualState,
	req: VirtualRequest,
): Response | null {
	const route = `${req.method} ${req.url.pathname}`;
	if (route === "POST /api/shares") return handleSharePost(state, req.bodyText);
	if (route === "GET /api/shares") return shareOverview(state);
	return handleShareListOrDelete(state, req);
}

function shareOverview(state: VirtualState): Response {
	return jsonResponse({
		vaultId: state.account.vault?.id ?? null,
		shares: state.shares,
		invitations: state.invitations,
		seats: createSeatSummary(state.guestCapReached),
		links: state.links,
	});
}
