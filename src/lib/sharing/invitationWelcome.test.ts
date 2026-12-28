import { afterEach, describe, expect, it } from "vitest";
import {
	acceptedInvitation,
	resetAcceptedInvitationForTests,
} from "./invitationWelcome";

function openAt(address: string, state: unknown = null) {
	window.history.replaceState(state, "", address);
	resetAcceptedInvitationForTests();
}

afterEach(() => openAt("/"));

describe("the first visit after accepting an invitation", () => {
	it("is told by the address, which then names only the note", () => {
		openAt("/vaults/v_1/?note=notes%2Fplan.md&welcome=1", { kept: true });

		expect(acceptedInvitation()).toBe("note");

		expect(window.location.pathname).toBe("/vaults/v_1/");
		expect(window.location.search).toBe("?note=notes%2Fplan.md");
		expect(window.history.state).toEqual({ kept: true });
	});

	it("is a whole vault's when the address names no note", () => {
		openAt("/vaults/v_1/?welcome=1");
		expect(acceptedInvitation()).toBe("vault");
		expect(window.location.search).toBe("");
	});

	it("stays the first one until the page is left", () => {
		openAt("/vaults/v_1/?welcome=1");
		expect(acceptedInvitation()).toBe("vault");
		expect(acceptedInvitation()).toBe("vault");

		resetAcceptedInvitationForTests();
		expect(acceptedInvitation()).toBeNull();
	});

	it("is none without the mark, and leaves the address alone", () => {
		openAt("/vaults/v_1/?note=plan.md");
		expect(acceptedInvitation()).toBeNull();
		expect(window.location.search).toBe("?note=plan.md");
	});
});
