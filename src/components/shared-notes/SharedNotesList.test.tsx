import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import { onPhone } from "../../hooks/phoneNoteStackStore.testUtils";
import { NO_ACCOUNT, NORA } from "../../lib/account/account.testUtils";
import { openPage } from "../../lib/account/accountPages";
import { resetAccountForTests } from "../../lib/account/accountStore";
import {
	isSharedListOpen,
	setSharedListOpen,
} from "../../lib/sharing/sharedList";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { LeaveShareDialog } from "../sharing/LeaveShareDialog";
import { openIncomingShare } from "../sharing/shareView";
import { SharedNotesList } from "./SharedNotesList";
import {
	answerSharedNotes,
	BREAD,
	leaveSharedNotes,
	openAsGuest,
	shared,
} from "./sharedNotes.testUtils";

vi.mock("../../lib/account/accountPages", () => ({
	openLogIn: vi.fn(),
	openPage: vi.fn(),
}));
vi.mock("../sharing/shareView", async (importOriginal) => ({
	...(await importOriginal<typeof import("../sharing/shareView")>()),
	openIncomingShare: vi.fn(),
}));

const NOTE = makeEntry({ path: BREAD, title: "Bread" });
const SOUP = shared({ scope: "soup.md", title: "Soup", vaultId: "v_2" });

const onOpenNote = vi.fn();
const onOpenSettings = vi.fn();

function renderList(...incoming: IncomingShare[]): void {
	answerSharedNotes(incoming);
	render(
		<TooltipProvider>
			<SharedNotesList
				entries={[NOTE]}
				activePath={BREAD}
				onOpenNote={onOpenNote}
				onOpenSettings={onOpenSettings}
				locale="en"
			/>
		</TooltipProvider>,
	);
}

function row(name: RegExp): Promise<HTMLElement> {
	return screen.findByRole("option", { name });
}

function press(target: Element, key: string, init: KeyboardEventInit = {}) {
	fireEvent.keyDown(target, { key, ...init });
}

beforeEach(() => {
	vi.clearAllMocks();
	openAsGuest();
});

afterEach(leaveSharedNotes);

describe("what others share with this person", () => {
	it("lists it from every vault, with the open note marked", async () => {
		renderList(shared(), SOUP);
		expect(await row(/Bread/)).toHaveAttribute("aria-selected", "true");
		expect(await row(/Soup/)).toHaveAttribute("aria-selected", "false");
		expect(screen.getByText("Shared with me")).toBeVisible();
	});

	it("opens a note of this vault in place, and another vault's on its own page", async () => {
		renderList(shared(), SOUP);
		fireEvent.click(await row(/Bread/));
		expect(onOpenNote).toHaveBeenCalledWith(NOTE);
		expect(openIncomingShare).not.toHaveBeenCalled();

		fireEvent.click(await row(/Soup/));
		expect(openIncomingShare).toHaveBeenCalledWith(
			expect.objectContaining({ vaultId: "v_2", scope: "soup.md" }),
		);
		expect(isSharedListOpen()).toBe(true);
	});

	it("goes through the rows with the arrow keys", async () => {
		renderList(shared(), SOUP);
		const bread = await row(/Bread/);
		const list = screen.getByRole("listbox", { name: "Shared with me" });
		press(list, "ArrowDown");
		expect(bread).toHaveFocus();
		press(bread, "ArrowDown");
		press(document.activeElement ?? list, "ArrowDown");
		expect(await row(/Soup/)).toHaveFocus();
		press(document.activeElement ?? list, "Enter");
		expect(openIncomingShare).toHaveBeenCalledOnce();
		press(document.activeElement ?? list, "ArrowUp");
		expect(bread).toHaveFocus();
	});

	it("looks for a note by its name or by who shared it", async () => {
		renderList(shared(), SOUP);
		await row(/Soup/);
		fireEvent.click(screen.getByRole("button", { name: "Search notes" }));
		const search = screen.getByRole("textbox");
		fireEvent.change(search, { target: { value: "soup" } });
		await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
		fireEvent.change(search, { target: { value: "pizza" } });
		expect(await screen.findByText("No matching notes")).toBeVisible();
		press(search, "Escape");
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(screen.getAllByRole("option")).toHaveLength(2);
	});

	it("starts to search with the note list's shortcut", async () => {
		renderList(shared());
		press(await row(/Bread/), "f", { code: "KeyF", ctrlKey: true });
		expect(screen.getByRole("textbox")).toBeVisible();
	});

	it("says when nothing is shared, and when the list couldn't be read", async () => {
		renderList();
		expect(
			await screen.findByText("Nothing has been shared with you yet."),
		).toBeVisible();
	});

	it("says so when what was shared couldn't be loaded", async () => {
		vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
		render(
			<TooltipProvider>
				<SharedNotesList
					entries={[NOTE]}
					activePath={null}
					onOpenNote={onOpenNote}
					onOpenSettings={onOpenSettings}
					locale="en"
				/>
			</TooltipProvider>,
		);
		expect(
			await screen.findByText(
				"The notes others share with you couldn’t be loaded.",
			),
		).toBeVisible();
	});

	it("tells a whole vault from a note", async () => {
		renderList(
			shared(),
			shared({ scope: ACCESS_VAULT_SCOPE, title: null, vaultId: "v_3" }),
		);
		fireEvent.click(await row(/Kitchen/));
		expect(openIncomingShare).toHaveBeenCalledWith(
			expect.objectContaining({ scope: ACCESS_VAULT_SCOPE, vaultId: "v_3" }),
		);
	});
});

describe("leaving something from the list", () => {
	async function leave(name: string): Promise<void> {
		render(<LeaveShareDialog locale="en" />);
		fireEvent.contextMenu(await screen.findByText(name));
		fireEvent.click(screen.getByRole("menuitem", { name: "Leave…" }));
		expect(screen.queryByRole("menu")).toBeNull();
		expect(await screen.findByRole("dialog")).toHaveAccessibleName(
			`Leave “${name}”?`,
		);
		fireEvent.click(screen.getByRole("button", { name: "Leave" }));
	}

	it("takes it off, and the open note stays", async () => {
		renderList(shared(), SOUP);
		await leave("Soup");
		await waitFor(() => expect(screen.queryByText("Soup")).toBeNull());
		expect(await row(/Bread/)).toHaveAttribute("aria-selected", "true");
		expect(openPage).not.toHaveBeenCalled();
	});

	it("stays with another note of the same vault, too", async () => {
		renderList(shared(), shared({ scope: "recipes/tea.md", title: "Tea" }));
		await leave("Tea");
		await waitFor(() => expect(screen.queryByText("Tea")).toBeNull());
		expect(openPage).not.toHaveBeenCalled();
	});

	it("goes on to what is left when it was the open note", async () => {
		renderList(shared(), SOUP);
		await leave("Bread");
		await waitFor(() => expect(openPage).toHaveBeenCalledWith("/shared"));
		expect(screen.getByRole("dialog")).toBeVisible();
	});
});

describe("the way to a vault of one's own", () => {
	it("is offered below the list to people without one", async () => {
		renderList(shared());
		const hint = screen.getByTestId("own-vault-hint");
		fireEvent.click(within(hint).getByRole("button"));
		expect(openPage).toHaveBeenCalledWith("/onboarding");
	});

	it("isn't one of the list's rows", () => {
		renderList(shared());
		const list = screen.getByRole("listbox", { name: "Shared with me" });
		expect(within(list).queryByTestId("own-vault-hint")).toBeNull();
	});

	it.each([
		["who have one", { status: "ready", account: NORA }],
		["whose session ended", { status: "logged_out", account: null }],
		["the server doesn't know yet", { status: "unknown", account: null }],
	] as const)("isn't offered to people %s", (_who, account) => {
		resetAccountForTests(account);
		renderList(shared());
		expect(screen.queryByTestId("own-vault-hint")).toBeNull();
	});

	it("is offered to someone who came without an account of their own", () => {
		resetAccountForTests({ status: "ready", account: NO_ACCOUNT });
		renderList(shared());
		expect(screen.getByTestId("own-vault-hint")).toBeVisible();
	});
});

describe("the shared list's way out", () => {
	it("is in its header", () => {
		setSharedListOpen(true);
		renderList(shared());
		fireEvent.click(screen.getByRole("button", { name: "Close list" }));
		expect(isSharedListOpen()).toBe(false);
	});
});

describe("what others share, on a phone", () => {
	it("isn't put away: the note is one step further", () => {
		onPhone("list");
		renderList(shared());
		expect(screen.queryByRole("button", { name: "Close list" })).toBeNull();
	});

	it("has the account in its top bar, with the way to the settings", async () => {
		onPhone("list");
		renderList(shared());
		fireEvent.click(await screen.findByRole("button", { name: "Account" }));
		fireEvent.click(screen.getByText("Settings"));
		expect(onOpenSettings).toHaveBeenCalled();
	});

	it("shows a tapped note, and closes the list for one of another vault", async () => {
		const { showNote } = onPhone("list");
		setSharedListOpen(true);
		renderList(shared(), SOUP);
		fireEvent.click(await row(/Bread/));
		await waitFor(() => expect(showNote).toHaveBeenCalled());
		fireEvent.click(await row(/Soup/));
		expect(isSharedListOpen()).toBe(false);
	});
});
