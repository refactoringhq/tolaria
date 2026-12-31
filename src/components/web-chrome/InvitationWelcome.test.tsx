import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
} from "../../lib/account/account.testUtils";
import { resetAcceptedInvitationForTests } from "../../lib/sharing/invitationWelcome";
import { trackInvitationOpened } from "../../lib/sharing/sharingAnalytics";
import { InvitationWelcome } from "./InvitationWelcome";

vi.mock("../../lib/sharing/sharingAnalytics", () => ({
	trackInvitationOpened: vi.fn(),
}));

function arrive(address: string) {
	openHostedFront(address);
	resetAcceptedInvitationForTests();
	return render(<InvitationWelcome locale="en" />);
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
	vi.useRealTimers();
	leaveHostedFront();
	resetAcceptedInvitationForTests();
	vi.mocked(trackInvitationOpened).mockClear();
});

describe("the welcome after accepting an invitation", () => {
	it("says where the note can be found again, for eight seconds", () => {
		const { rerender } = arrive("/vaults/v_1/?note=plan.md&welcome=1");
		expect(
			screen.getByText(/You’re in\. You can find this note/),
		).toBeVisible();
		expect(trackInvitationOpened).toHaveBeenCalledExactlyOnceWith("note");

		act(() => vi.advanceTimersByTime(7_000));
		rerender(<InvitationWelcome locale="en" />);
		expect(screen.getByText(/You’re in/)).toBeVisible();

		act(() => vi.advanceTimersByTime(1_100));
		expect(screen.queryByText(/You’re in/)).toBeNull();
	});

	it("says it of the vault to a new member", () => {
		arrive("/vaults/v_1/?welcome=1");
		expect(screen.getByText(/You can find this vault again/)).toBeVisible();
		expect(trackInvitationOpened).toHaveBeenCalledExactlyOnceWith("vault");
	});

	it("says nothing on any other visit", () => {
		arrive("/vaults/v_1/?note=plan.md");
		expect(screen.queryByText(/You’re in/)).toBeNull();
		expect(trackInvitationOpened).not.toHaveBeenCalled();
	});
});
