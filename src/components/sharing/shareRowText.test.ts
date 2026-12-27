import { describe, expect, it } from "vitest";
import {
	DAY_MS,
	invitation,
	NOW,
	onGitHub,
} from "../../lib/sharing/invitations.testUtils";
import { invitedName, invitedText, isExpired, kindText } from "./shareRowText";

const NOTE = { scope: "notes/plan.md", title: "The plan" };
const VAULT = { scope: "*", title: "" };

describe("member or guest", () => {
	it("says it for people of the open note", () => {
		expect(kindText(NOTE, { kind: "guest", inVault: false }, "en")).toBe(
			"Guest",
		);
		expect(kindText(VAULT, { kind: "member", inVault: false }, "en")).toBe(
			"Member",
		);
	});

	it("names the note in the whole vault's list", () => {
		expect(kindText(NOTE, { kind: "guest", inVault: true }, "en")).toBe(
			"Guest on The plan",
		);
		expect(
			kindText(
				{ scope: "notes/plan.md" },
				{ kind: "guest", inVault: true },
				"en",
			),
		).toBe("Guest on plan");
	});

	it("names a note a member has on top of the vault", () => {
		expect(kindText(NOTE, { kind: "member", inVault: true }, "en")).toBe(
			"Member · The plan",
		);
	});
});

describe("an invitation in the list", () => {
	it("calls the person what the owner typed", () => {
		expect(invitedName(invitation())).toBe("iris@example.com");
		expect(invitedName(onGitHub())).toBe("@iris");
	});

	it.each([
		[0, "Invited today"],
		[1, "Invited yesterday"],
		[3, "Invited 3 days ago"],
	])("says when the last email went out, %i days ago", (days, text) => {
		const sentAt = NOW - days * DAY_MS;
		expect(invitedText(invitation({ sentAt }), NOW, "en")).toBe(text);
	});

	it("counts days by the calendar and never into the future", () => {
		const lateYesterday = new Date(NOW).setHours(-1);
		expect(invitedText(invitation({ sentAt: lateYesterday }), NOW, "en")).toBe(
			"Invited yesterday",
		);
		expect(invitedText(invitation({ sentAt: NOW + 60_000 }), NOW, "en")).toBe(
			"Invited today",
		);
	});

	it("says when it took too long", () => {
		const old = invitation({ expiresAt: NOW });
		expect(isExpired(old, NOW)).toBe(true);
		expect(isExpired(old, NOW - 1)).toBe(false);
		expect(invitedText(old, NOW, "en")).toBe("Invitation expired");
	});
});
