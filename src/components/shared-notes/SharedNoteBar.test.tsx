import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { openPage } from "../../lib/account/accountPages";
import { isSharedListOpen } from "../../lib/sharing/sharedList";
import { refreshSharing } from "../../lib/sharing/sharingStore";
import { trackEvent } from "../../lib/telemetry";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { BreadcrumbBar } from "../BreadcrumbBar";
import { PhoneNoteBackBar } from "../phone/PhoneNoteBackBar";
import { LeaveShareDialog } from "../sharing/LeaveShareDialog";
import {
	answerSharedNotes,
	BREAD,
	leaveSharedNotes,
	openAsGuest,
	openAsVisitor,
	shared,
} from "./sharedNotes.testUtils";

vi.mock("../../lib/account/accountPages", () => ({
	openLogIn: vi.fn(),
	openPage: vi.fn(),
}));
vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

const NOTE = makeEntry({ path: BREAD, filename: "bread.md", title: "Bread" });

function renderBar(): void {
	render(
		<BreadcrumbBar
			entry={NOTE}
			wordCount={12}
			showDiffToggle={false}
			diffMode={false}
			diffLoading={false}
			onToggleDiff={vi.fn()}
			onToggleRaw={vi.fn()}
			onDelete={vi.fn()}
			onArchive={vi.fn()}
			onToggleFavorite={vi.fn()}
			onToggleInspector={vi.fn()}
			onToggleNoteWidth={vi.fn()}
			onToggleTableOfContents={vi.fn()}
			onCopyDeepLink={vi.fn()}
			onExportPdf={vi.fn()}
			locale="en"
		/>,
	);
}

function buttonNames(): (string | null)[] {
	return screen
		.getAllByRole("button")
		.map((button) => button.getAttribute("aria-label") ?? button.textContent);
}

beforeEach(() => {
	vi.clearAllMocks();
	answerSharedNotes();
});

afterEach(leaveSharedNotes);

describe("the bar above a note someone else shared", () => {
	it("says whose note it is and what the guest may do with it", async () => {
		openAsGuest("editor");
		renderBar();
		expect(await screen.findByText("Shared by Nora Lindqvist")).toBeVisible();
		expect(screen.getByTestId("shared-role-badge")).toHaveTextContent(
			"Can edit",
		);
	});

	it("keeps the vault's folders and what only its people can do to itself", () => {
		openAsGuest("editor");
		renderBar();
		expect(screen.queryByText("recipes")).toBeNull();
		expect(screen.queryByTestId("breadcrumb-filename-trigger")).toBeNull();
		expect(buttonNames()).not.toContain("Open the properties panel");
		fireEvent.click(screen.getByRole("button", { name: "More note actions" }));
		const rows = screen.getAllByRole("menuitem").map((row) => row.textContent);
		expect(rows).toHaveLength(2);
		expect(rows.at(0)).toContain("Export note as PDF");
		expect(rows.at(1)).toBe("Copy link");
	});

	it("lets a guest leave the note once the page knows how it was shared", async () => {
		answerSharedNotes([shared()]);
		openAsGuest();
		renderBar();
		render(<LeaveShareDialog locale="en" />);
		await act(refreshSharing);
		fireEvent.click(screen.getByRole("button", { name: "More note actions" }));
		fireEvent.click(
			screen.getByRole("menuitem", { name: "Leave shared note…" }),
		);
		expect(await screen.findByTestId("leave-share-dialog")).toHaveTextContent(
			"Leave “Bread”?You’ll no longer be able to open it, unless Nora Lindqvist shares it with you again.",
		);
	});

	it("leads a guest to everything that was shared with them", () => {
		openAsGuest();
		renderBar();
		fireEvent.click(screen.getByTestId("open-shared-list"));
		expect(isSharedListOpen()).toBe(true);
		expect(screen.queryByTestId("open-shared-list")).toBeNull();
	});

	it("offers a link's visitor their account or a new one, and nothing of the note's", async () => {
		openAsVisitor();
		renderBar();
		expect(await screen.findByText("Shared by Nora Lindqvist")).toBeVisible();
		expect(screen.getByTestId("shared-role-badge")).toHaveTextContent(
			"View only",
		);
		expect(buttonNames()).toEqual(["Log in", "Try Tolaria"]);

		fireEvent.click(screen.getByRole("button", { name: "Try Tolaria" }));
		expect(openPage).toHaveBeenLastCalledWith("/signup");
		expect(trackEvent).toHaveBeenLastCalledWith("share_link_visitor_left", {
			choice: "try",
		});
		fireEvent.click(screen.getByRole("button", { name: "Log in" }));
		expect(openPage).toHaveBeenLastCalledWith("/login");
	});

	it("leaves the own vault's notes as they are", () => {
		renderBar();
		expect(screen.queryByTestId("shared-role-badge")).toBeNull();
		expect(screen.getByTestId("breadcrumb-filename-trigger")).toBeVisible();
	});
});

describe("a phone's bar above a note someone else shared", () => {
	function renderPhoneBar(): void {
		render(<PhoneNoteBackBar notePath={BREAD} locale="en" />);
	}

	it("leads a guest back to what was shared, and says what they may do", () => {
		openAsGuest();
		const { backToList } = onPhone("note");
		renderPhoneBar();
		expect(screen.getByTestId("shared-role-badge")).toHaveTextContent(
			"View only",
		);
		fireEvent.click(screen.getByRole("button", { name: "Shared with me" }));
		expect(backToList).toHaveBeenCalled();
	});

	it("has the ways on for a visitor, who has no list to go back to", () => {
		openAsVisitor();
		onPhone("note");
		renderPhoneBar();
		expect(screen.getByText("Tolaria")).toBeVisible();
		expect(buttonNames()).toEqual(["Log in", "Try Tolaria"]);
	});

	it("doesn't repeat in the note's bar what the top bar says", async () => {
		openAsVisitor();
		onPhone("note");
		renderBar();
		expect(await screen.findByText("Shared by Nora Lindqvist")).toBeVisible();
		expect(screen.queryAllByRole("button")).toEqual([]);
		expect(screen.queryByText("Tolaria")).toBeNull();
	});

	it("is missing on a wide screen", () => {
		openAsGuest();
		const { container } = render(
			<PhoneNoteBackBar notePath={BREAD} locale="en" />,
		);
		expect(container).toBeEmptyDOMElement();
	});
});
