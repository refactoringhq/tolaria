import { afterEach, describe, expect, it, vi } from "vitest";
import {
	cancelInvitation,
	changeInvitationRole,
	type InviteRequest,
	renewInvitation,
	sendInvitation,
} from "./invitations";
import { invitation, seatQuote } from "./invitations.testUtils";
import type { OutgoingShare } from "./sharesApi";

const SHARE: OutgoingShare = {
	id: "s_1",
	scope: "notes/plan.md",
	role: "editor",
	grantee: { userId: "u_iris", email: "iris@example.com", github: null },
};

const NOTE: InviteRequest = {
	vaultId: "v_1",
	invitee: { email: "iris@example.com" },
	role: "editor",
	path: "notes/plan.md",
	title: "The plan",
};

const VAULT: InviteRequest = { ...NOTE, path: null, title: "" };

function answer(body: unknown, status = 200) {
	const fetch = vi.fn<typeof globalThis.fetch>(async () =>
		Response.json(body, { status }),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

function refusal(code: string, status: number, more = {}) {
	return answer({ error: { code, message: "No." }, ...more }, status);
}

/** What was sent last: method, address and body. */
function lastRequest(fetch: ReturnType<typeof answer>) {
	const [url, init] = fetch.mock.lastCall ?? [];
	const body = init?.body ? JSON.parse(String(init.body)) : undefined;
	return { url, method: init?.method, body };
}

afterEach(() => vi.unstubAllGlobals());

describe("inviting someone", () => {
	it("gives a person with an account the note at once", async () => {
		const fetch = answer({ share: SHARE, sent: true }, 201);

		const outcome = await sendInvitation(NOTE);

		expect(outcome).toEqual({ kind: "shared", share: SHARE, sent: true });
		expect(lastRequest(fetch)).toEqual({
			url: "/api/shares",
			method: "POST",
			body: {
				email: "iris@example.com",
				role: "editor",
				vaultId: "v_1",
				path: "notes/plan.md",
				title: "The plan",
			},
		});
	});

	it("invites everyone else, and knows whether they were emailed", async () => {
		answer({ invitation: invitation(), sent: true }, 201);
		await expect(sendInvitation(NOTE)).resolves.toEqual({
			kind: "invited",
			invitation: invitation(),
			sent: true,
		});

		answer({ invitation: invitation() }, 201);
		await expect(sendInvitation(NOTE)).resolves.toMatchObject({ sent: false });
	});

	it("comes back with the price of a seat, and sends the answer to it", async () => {
		refusal("seat_confirmation_required", 402, { seat: seatQuote() });
		await expect(sendInvitation(VAULT)).resolves.toEqual({
			kind: "seat",
			quote: seatQuote(),
		});

		const whole = invitation({ scope: "*", title: "Olive’s vault" });
		const fetch = answer({ invitation: whole, sent: true }, 201);
		await sendInvitation({ ...VAULT, confirmSeat: true });
		expect(lastRequest(fetch).body).toEqual({
			email: "iris@example.com",
			role: "editor",
			vaultId: "v_1",
			confirmSeat: true,
		});
	});

	it("asks nobody to agree to a price it can't read", async () => {
		const seat = { ...seatQuote(), amount: undefined };
		refusal("seat_confirmation_required", 402, { seat });
		await expect(sendInvitation(VAULT)).rejects.toMatchObject({
			code: "failed",
		});
	});

	it.each([
		["own_account", 400],
		["guest_limit", 402],
		["subscription_ended", 402],
		["share_limit", 409],
		["rate_limited", 429],
		["billing_error", 502],
		["billing_unavailable", 503],
	])("passes on why it was refused: %s", async (code, status) => {
		refusal(code, status);
		await expect(sendInvitation(NOTE)).rejects.toMatchObject({ code });
	});

	it("fails for an answer that is neither a share nor an invitation", async () => {
		answer({ ok: true });
		await expect(sendInvitation(NOTE)).rejects.toMatchObject({
			code: "failed",
		});
	});

	it.each<[string, Partial<InviteRequest>]>([
		["a path that leads out of the vault", { path: "../secret.md" }],
		["nobody", { invitee: { email: "" } }],
		["no vault", { vaultId: "" }],
	])("sends nothing with %s", async (_what, changes) => {
		const fetch = answer({});
		await expect(sendInvitation({ ...NOTE, ...changes })).rejects.toMatchObject(
			{ code: "invalid_request" },
		);
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("an open invitation", () => {
	it("gets another role", async () => {
		const viewer = invitation({ role: "viewer" });
		const fetch = answer({ invitation: viewer });
		await expect(
			changeInvitationRole({ id: "i_1", role: "viewer" }),
		).resolves.toEqual(viewer);
		expect(lastRequest(fetch)).toEqual({
			url: "/api/shares/invitations/i_1",
			method: "PATCH",
			body: { role: "viewer" },
		});
	});

	it("is renewed, and says whether an email went out", async () => {
		const fetch = answer({ invitation: invitation(), sent: true });
		await expect(renewInvitation("i_1")).resolves.toEqual({
			invitation: invitation(),
			sent: true,
		});
		expect(lastRequest(fetch)).toEqual({
			url: "/api/shares/invitations/i_1/send",
			method: "POST",
			body: undefined,
		});
	});

	it("is taken back", async () => {
		const fetch = answer({ revoked: true });
		await expect(cancelInvitation("i_1")).resolves.toBeUndefined();
		expect(lastRequest(fetch)).toMatchObject({
			url: "/api/shares/invitations/i_1",
			method: "DELETE",
		});
	});

	it("may be gone: accepted or taken back in the meantime", async () => {
		refusal("not_found", 404);
		const gone = { code: "not_found" };
		await expect(renewInvitation("i_1")).rejects.toMatchObject(gone);
		await expect(cancelInvitation("i_1")).rejects.toMatchObject(gone);
		await expect(
			changeInvitationRole({ id: "i_1", role: "viewer" }),
		).rejects.toMatchObject(gone);
	});

	it("fails for an answer without an invitation", async () => {
		answer({});
		await expect(
			changeInvitationRole({ id: "i_1", role: "viewer" }),
		).rejects.toMatchObject({
			code: "failed",
		});
	});
});
