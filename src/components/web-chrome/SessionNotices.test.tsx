import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import {
	trackSessionEnded,
	trackSessionResumed,
} from "../../lib/account/accountAnalytics";
import { resetAccountForTests } from "../../lib/account/accountStore";
import { memoryOfflineEditStorage } from "../../lib/offline/offlineEditStorage.testUtils";
import {
	keepOfflineEdit,
	resetOfflineEditsForTests,
} from "../../lib/offline/offlineEdits";
import { SessionNotices } from "./SessionNotices";

vi.mock("../../lib/account/accountAnalytics", () => ({
	trackSessionEnded: vi.fn(),
	trackSessionResumed: vi.fn(),
}));

const FILES = "https://front.test/v1/files";

function show(visibility: DocumentVisibilityState): void {
	vi.spyOn(document, "visibilityState", "get").mockReturnValue(visibility);
}

const endSession = () =>
	act(() => resetAccountForTests({ status: "logged_out", account: NORA }));

/** The person has logged in again, and what waited has been sent. */
async function logInAgain(times = 1): Promise<void> {
	await act(async () => {
		resetAccountForTests({ status: "ready", account: NORA });
		await vi.waitFor(() =>
			expect(trackSessionResumed).toHaveBeenCalledTimes(times),
		);
	});
}

const goOn = () =>
	fireEvent.click(screen.getByRole("button", { name: "Not now" }));

async function typeInto(...notes: string[]): Promise<void> {
	for (const path of notes)
		await act(() =>
			keepOfflineEdit({ path, content: "typed on", baseRevision: "1" }),
		);
}

beforeEach(() => {
	resetOfflineEditsForTests(memoryOfflineEditStorage());
	openHostedFront();
	const written = () => new Response("{}", { headers: { etag: '"2"' } });
	stubFront({ [`${FILES}/a.md`]: written, [`${FILES}/b.md`]: written });
	resetAccountForTests({ status: "ready", account: NORA });
	render(
		<>
			<textarea aria-label="Note" />
			<SessionNotices locale="en" />
		</>,
	);
});

afterEach(() => {
	resetAccountForTests();
	leaveHostedFront();
	vi.restoreAllMocks();
	vi.mocked(trackSessionEnded).mockClear();
	vi.mocked(trackSessionResumed).mockClear();
});

describe("when the session ends while somebody works (TOL-639)", () => {
	it("is nothing to talk about before", () => {
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.queryByTestId("web-notice")).toBeNull();
	});

	it("says what happens to their changes, and logs in in another tab", () => {
		endSession();
		expect(
			screen.getByRole("dialog", { name: "You’ve been logged out" }),
		).toHaveTextContent(
			"Your changes are saved on this device and are sent as soon as you log in again.",
		);
		const logIn = screen.getByRole("link", { name: "Log in again" });
		expect(logIn).toHaveAttribute("href", "/login?next=/auth/done");
		expect(logIn).toHaveAttribute("target", "_blank");
		expect(trackSessionEnded).toHaveBeenCalledOnce();
	});

	it("keeps a notice in sight for whoever goes on without logging in", () => {
		endSession();
		goOn();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(screen.getByTestId("web-notice")).toHaveTextContent(
			"You’re logged out. Changes are saved on this device until you log in.",
		);
		expect(screen.getByRole("link", { name: "Log in again" })).toHaveAttribute(
			"href",
			"/login?next=/auth/done",
		);
	});

	it("leaves the caret in the note when the notice's link is clicked", () => {
		endSession();
		goOn();
		const link = screen.getByRole("link", { name: "Log in again" });
		// Answers false when the page keeps the browser from moving the focus.
		expect(fireEvent.mouseDown(link)).toBe(false);
	});

	it("doesn't let the next key press a button, and gives the caret back", async () => {
		const note = screen.getByRole("textbox", { name: "Note" });
		note.focus();
		endSession();
		expect(screen.getByRole("dialog")).toHaveFocus();
		goOn();
		await vi.waitFor(() => expect(note).toHaveFocus());
	});
});

describe("when the person has logged in again (TOL-639)", () => {
	it.each([
		[[], "You’re back."],
		[["a.md"], "You’re back. 1 change synced."],
		[["a.md", "b.md"], "You’re back. 2 changes synced."],
	])("says how much was sent: %j", async (notes, message) => {
		endSession();
		await typeInto(...notes);
		await logInAgain();
		expect(screen.getByText(message)).toBeVisible();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(trackSessionResumed).toHaveBeenCalledWith({ changes: notes.length });
	});

	it("waits with the message until they look at this page again", async () => {
		endSession();
		show("hidden");
		await logInAgain();
		expect(screen.queryByText("You’re back.")).toBeNull();

		show("visible");
		act(() => void document.dispatchEvent(new Event("visibilitychange")));
		expect(screen.getByText("You’re back.")).toBeVisible();
	});

	it("asks again when the next session ends", async () => {
		endSession();
		goOn();
		await logInAgain();
		expect(screen.queryByTestId("web-notice")).toBeNull();

		endSession();
		expect(screen.getByRole("dialog")).toBeVisible();
		expect(trackSessionEnded).toHaveBeenCalledTimes(2);
	});
});
