import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
} from "../../lib/account/account.testUtils";
import type { ShareInvitation } from "../../lib/sharing/invitationRecords";
import {
	DAY_MS,
	invitation,
	onGitHub,
	seatQuote,
} from "../../lib/sharing/invitations.testUtils";
import type { OutgoingShare } from "../../lib/sharing/sharesApi";
import {
	getSharing,
	resetSharingForTests,
} from "../../lib/sharing/sharingStore";
import {
	available,
	bodiesSent,
	chooseOption,
	inviteFromDialog,
	NOTE,
	openShareDialog,
	shareApi,
	TITLE,
} from "./shareDialog.testUtils";

// TOL-638: people without an account are invited, a member's seat is only charged once they
// accept, and until then the owner can change, renew, send by hand or take back the invitation.

const ANA: OutgoingShare = {
	id: "s_ana",
	scope: NOTE,
	role: "editor",
	grantee: { userId: "u_ana", email: "ana@example.com", github: "ana" },
};

/** Emailed this moment. */
function invitedNow(changes: Partial<ShareInvitation> = {}): ShareInvitation {
	const now = Date.now();
	const times = { createdAt: now, sentAt: now, expiresAt: now + 14 * DAY_MS };
	return invitation({ ...times, ...changes });
}

function answerInvitation(record: ShareInvitation, sent: boolean) {
	return () => Response.json({ invitation: record, sent }, { status: 201 });
}

async function openMenu() {
	fireEvent.pointerDown(screen.getByTestId("share-invitation-menu"), {
		button: 0,
		ctrlKey: false,
		pointerType: "mouse",
	});
	return within(await screen.findByRole("menu"));
}

beforeAll(() => {
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.releasePointerCapture ??= () => {};
});

beforeEach(() => openHostedFront());

afterEach(() => {
	leaveHostedFront();
	resetSharingForTests();
});

describe("inviting someone without an account", () => {
	it("lists them as invited, with what they will get", async () => {
		const fetch = shareApi({
			"POST /api/shares": answerInvitation(invitedNow(), true),
		});
		await openShareDialog(available());

		inviteFromDialog("iris@example.com");

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Invitation sent to iris@example.com.",
		);
		const row = screen.getByTestId("share-invitation");
		expect(row).toHaveTextContent("iris@example.com");
		expect(row).toHaveTextContent("Invited today · Guest");
		expect(screen.getByTestId("share-invitee")).toHaveValue("");
		expect(bodiesSent(fetch, "POST")).toEqual([
			{
				email: "iris@example.com",
				role: "editor",
				vaultId: "v_1",
				path: NOTE,
				title: TITLE,
			},
		]);
	});

	it.each([
		[
			"iris@example.com",
			invitedNow(),
			"We couldn’t email iris@example.com. Copy the invite link and send it yourself.",
		],
		[
			"@iris",
			onGitHub({ sentAt: Date.now() }),
			"We can only email an address, not a GitHub username. Copy the invite link and send it to @iris yourself.",
		],
	])(
		"says how %s gets the link when no email went out",
		async (who, record, text) => {
			shareApi({ "POST /api/shares": answerInvitation(record, false) });
			await openShareDialog(available());

			inviteFromDialog(who);

			expect(await screen.findByTestId("share-success")).toHaveTextContent(
				text,
			);
		},
	);

	it("says that it went out again to someone invited before", async () => {
		const first = invitation();
		shareApi({
			"POST /api/shares": answerInvitation(
				invitedNow({ createdAt: first.createdAt }),
				true,
			),
		});
		await openShareDialog(available({ invitations: [first] }));

		inviteFromDialog("iris@example.com");

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Invitation sent again to iris@example.com.",
		);
		expect(screen.getAllByTestId("share-invitation")).toHaveLength(1);
	});

	it.each([
		[true, "ana@example.com can open it now. We’ve emailed them the link."],
		[false, "ana@example.com can now open it from Shared with me."],
	])(
		"tells apart who has an account and gets it at once (emailed: %s)",
		async (sent, text) => {
			shareApi({
				"POST /api/shares": () =>
					Response.json({ share: ANA, sent }, { status: 201 }),
			});
			await openShareDialog(available());

			inviteFromDialog("ana@example.com");

			expect(await screen.findByTestId("share-success")).toHaveTextContent(
				text,
			);
			expect(screen.getByTestId("share-person")).toHaveTextContent("@ana");
			expect(screen.queryByTestId("share-invitation")).toBeNull();
		},
	);

	it("asks nothing of the front end for someone who has the note already", async () => {
		const fetch = shareApi();
		await openShareDialog(available({ outgoing: [ANA] }));

		inviteFromDialog("ANA@example.com");

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"@ana already has access. Change it in the list below.",
		);
		expect(bodiesSent(fetch, "POST")).toHaveLength(0);
	});
});

describe("the price of a member's seat", () => {
	/** The front end names the price first, and invites once the owner agreed to it. */
	function askForVault() {
		const member = invitedNow({ scope: "*", title: "Olive’s vault" });
		const agreed = answerInvitation(member, true);
		return shareApi({
			"POST /api/shares": (init) =>
				JSON.parse(String(init.body)).confirmSeat
					? agreed()
					: Response.json(
							{
								error: { code: "seat_confirmation_required" },
								seat: seatQuote(),
							},
							{ status: 402 },
						),
		});
	}

	async function inviteToVault() {
		await openShareDialog(available());
		chooseOption(screen.getByTestId("share-scope"), "Entire vault");
		inviteFromDialog("iris@example.com");
		await screen.findByTestId("share-seat-confirmation");
	}

	it("is said before anyone is invited, and taken when the owner agrees", async () => {
		const fetch = askForVault();
		await inviteToVault();

		expect(screen.getByRole("alertdialog")).toHaveAccessibleDescription(
			/adds 1 paid seat: 1 → 2 seats, \$192 a year instead of \$96\. \$48\.12 is charged when they accept\./u,
		);
		expect(getSharing().invitations).toHaveLength(0);
		fireEvent.click(screen.getByTestId("share-seat-confirm"));

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Invitation sent to iris@example.com.",
		);
		expect(screen.queryByTestId("share-seat-confirmation")).toBeNull();
		expect(screen.getByTestId("share-invitation")).toHaveTextContent("Member");
		const offer = { email: "iris@example.com", role: "editor", vaultId: "v_1" };
		expect(bodiesSent(fetch, "POST")).toEqual([
			offer,
			{ ...offer, confirmSeat: true },
		]);
	});

	it("invites nobody when the owner says no", async () => {
		const fetch = askForVault();
		await inviteToVault();

		fireEvent.click(screen.getByTestId("share-seat-cancel"));

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Nothing changed: no seat was added.",
		);
		expect(screen.getByTestId("share-invitee")).toHaveValue("iris@example.com");
		expect(bodiesSent(fetch, "POST")).toHaveLength(1);
	});

	it.each([
		[
			"subscription_ended",
			"Your vault is read-only. Renew your plan to invite people.",
		],
		[
			"billing_error",
			"We couldn’t get the price of another seat, so nobody was invited. Try again.",
		],
		[
			"billing_unavailable",
			"Billing isn’t available right now, so nobody was invited. Try again later.",
		],
		["own_account", "This is your own account. You already have access."],
		[
			"note_not_found",
			"This note isn’t saved in your vault yet. Wait a moment and try again.",
		],
		[
			"vault_unreachable",
			"Your vault can’t be reached right now, so nothing was changed. Try again in a minute.",
		],
	])("says why nobody was invited: %s", async (code, text) => {
		shareApi({
			"POST /api/shares": () =>
				Response.json({ error: { code } }, { status: 402 }),
		});
		await openShareDialog(available());

		inviteFromDialog("iris@example.com");

		expect(await screen.findByTestId("share-error")).toHaveTextContent(text);
	});
});

describe("an open invitation in the list", () => {
	it("comes before the people with access, the newest first", async () => {
		shareApi();
		const older = invitation({
			id: "i_0",
			email: "bo@example.com",
			createdAt: 1,
		});
		const elsewhere = invitation({ id: "i_9", scope: "other.md" });
		await openShareDialog(
			available({
				outgoing: [ANA],
				invitations: [older, elsewhere, onGitHub()],
			}),
		);

		const people = within(screen.getByTestId("share-people"));
		const names = people
			.getAllByRole("listitem")
			.map((row) => row.querySelector("span")?.textContent);
		expect(names).toEqual(["@iris", "bo@example.com", "@ana"]);
	});

	it("can offer another role", async () => {
		const fetch = shareApi({
			"PATCH /api/shares/invitations/i_1": () =>
				Response.json({ invitation: invitation({ role: "viewer" }) }),
		});
		await openShareDialog(available({ invitations: [invitation()] }));

		chooseOption(screen.getByTestId("share-invitation-role"), "Can view");

		await waitFor(() =>
			expect(screen.getByTestId("share-invitation-role")).toHaveTextContent(
				"Can view",
			),
		);
		expect(bodiesSent(fetch, "PATCH")).toEqual([{ role: "viewer" }]);
	});

	it("is sent again from its menu", async () => {
		shareApi({
			"POST /api/shares/invitations/i_1/send": answerInvitation(
				invitedNow(),
				true,
			),
		});
		const old = invitation({ expiresAt: 1 });
		await openShareDialog(available({ invitations: [old] }));
		expect(screen.getByTestId("share-invitation")).toHaveTextContent(
			"Invitation expired",
		);

		const menu = await openMenu();
		expect(menu.queryByTestId("share-invitation-copy")).toBeNull();
		fireEvent.click(menu.getByRole("menuitem", { name: "Resend invitation" }));

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Invitation sent again to iris@example.com.",
		);
		expect(screen.getByTestId("share-invitation")).toHaveTextContent(
			"Invited today",
		);
	});

	it("is only renewed for someone who can't be emailed, once it has expired", async () => {
		const longer = Date.now() + 14 * DAY_MS;
		shareApi({
			"POST /api/shares/invitations/i_2/send": answerInvitation(
				onGitHub({ sentAt: Date.now(), expiresAt: longer }),
				false,
			),
		});
		await openShareDialog(
			available({ invitations: [onGitHub({ expiresAt: 1 })] }),
		);

		fireEvent.click(
			(await openMenu()).getByRole("menuitem", { name: "Renew invitation" }),
		);

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"The invite link for @iris works for another 14 days.",
		);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		const menu = await openMenu();
		expect(menu.queryByTestId("share-invitation-resend")).toBeNull();
		expect(menu.getByTestId("share-invitation-copy")).toBeInTheDocument();
	});

	it("gives its link to send by hand", async () => {
		shareApi();
		const writeText = vi.fn(async () => {});
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		await openShareDialog(available({ invitations: [invitedNow()] }));

		fireEvent.click(
			(await openMenu()).getByRole("menuitem", { name: "Copy invite link" }),
		);

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"Invite link copied. It only works for iris@example.com.",
		);
		expect(writeText).toHaveBeenCalledWith(invitation().url);
	});

	it("is taken back from its menu", async () => {
		const fetch = shareApi({
			"DELETE /api/shares/invitations/i_1": () =>
				Response.json({ revoked: true }),
		});
		await openShareDialog(available({ invitations: [invitation()] }));

		fireEvent.click(
			(await openMenu()).getByRole("menuitem", { name: "Cancel invitation" }),
		);

		expect(await screen.findByTestId("share-success")).toHaveTextContent(
			"The invitation for iris@example.com no longer works.",
		);
		expect(screen.queryByTestId("share-invitation")).toBeNull();
		expect(screen.getByTestId("share-people-empty")).toBeInTheDocument();
		expect(bodiesSent(fetch, "DELETE")).toHaveLength(1);
	});

	it("shows how things are when it was accepted in the meantime", async () => {
		const before = { shares: [], invitations: [invitation()] };
		const after = { shares: [ANA], invitations: [] };
		let accepted = false;
		shareApi({
			"DELETE /api/shares/invitations/i_1": () => {
				accepted = true;
				return Response.json({ error: { code: "not_found" } }, { status: 404 });
			},
			"GET /api/shares": () =>
				Response.json({ vaultId: "v_1", ...(accepted ? after : before) }),
		});
		await openShareDialog(available({ invitations: [invitation()] }));

		fireEvent.click(
			(await openMenu()).getByRole("menuitem", { name: "Cancel invitation" }),
		);

		expect(await screen.findByTestId("share-error")).toHaveTextContent(
			"This changed in the meantime. You see the current state now.",
		);
		expect(screen.queryByTestId("share-invitation")).toBeNull();
		expect(screen.getByTestId("share-person")).toHaveTextContent("@ana");
	});
});
