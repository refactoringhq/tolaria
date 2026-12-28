import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { NORA } from "../../lib/account/account.testUtils";
import { resetAccountForTests } from "../../lib/account/accountStore";
import { SharedNotesCorner } from "./SharedNotesCorner";
import {
	answerSharedNotes,
	leaveSharedNotes,
	openAsGuest,
	openAsVisitor,
} from "./sharedNotes.testUtils";

const onOpenSettings = vi.fn();

function renderCorner({ isOffline = false } = {}): void {
	render(
		<SharedNotesCorner
			sync={{ isOffline, isReloading: false, locale: "en" }}
			onOpenSettings={onOpenSettings}
		/>,
	);
}

beforeEach(() => {
	vi.clearAllMocks();
	answerSharedNotes();
});

afterEach(leaveSharedNotes);

describe("the window's corner while there is no sidebar", () => {
	it("holds a guest's account, with the settings that have no button here", () => {
		openAsGuest();
		renderCorner();
		fireEvent.click(screen.getByRole("button", { name: "Account" }));
		fireEvent.click(screen.getByText("Settings"));
		expect(onOpenSettings).toHaveBeenCalled();
	});

	it("leaves the account to the list's bar on a phone", () => {
		openAsGuest();
		onPhone("note");
		renderCorner();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("tells a visitor who may type how the others see them", async () => {
		openAsVisitor("editor");
		renderCorner();
		fireEvent.click(
			screen.getByRole("button", { name: "Others see you as “Link visitor”" }),
		);
		await waitFor(() =>
			expect(
				screen.getByText(/What you change is saved under this name/),
			).toBeVisible(),
		);
	});

	it("never shows a visitor the account of whoever uses this browser", () => {
		openAsVisitor("editor");
		resetAccountForTests({ status: "ready", account: NORA });
		renderCorner();
		expect(screen.queryByRole("button", { name: "Account" })).toBeNull();
	});

	it("says nothing to a visitor who only reads", () => {
		openAsVisitor("viewer");
		renderCorner();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("only says what is wrong to the vault's own people", () => {
		renderCorner();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("says when the browser is offline, whoever it is", () => {
		openAsVisitor("viewer");
		renderCorner({ isOffline: true });
		expect(screen.getByTestId("status-sync-pill")).toBeVisible();
	});
});
