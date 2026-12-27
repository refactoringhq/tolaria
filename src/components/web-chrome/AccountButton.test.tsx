import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOLARIA_DOCS_URL } from "../../constants/feedback";
import {
	leaveHostedFront,
	NO_ACCOUNT,
	NORA,
	openHostedFront,
} from "../../lib/account/account.testUtils";
import { openLogIn, openPage } from "../../lib/account/accountPages";
import {
	type AccountState,
	resetAccountForTests,
} from "../../lib/account/accountStore";
import { logOut } from "../../lib/account/logOut";
import { countOfflineEdits } from "../../lib/offline/offlineEdits";
import { openExternalUrl } from "../../utils/url";
import { AccountButton } from "./AccountButton";

vi.mock("../../lib/account/logOut", () => ({ logOut: vi.fn() }));
vi.mock("../../lib/account/accountPages", () => ({
	openLogIn: vi.fn(),
	openPage: vi.fn(),
}));
vi.mock("../../lib/offline/offlineEdits", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../lib/offline/offlineEdits")>()),
	countOfflineEdits: vi.fn(),
}));
vi.mock("../../utils/url", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../utils/url")>()),
	openExternalUrl: vi.fn(),
}));

const LOGGED_IN: AccountState = { status: "ready", account: NORA };
const SHARED_NOTE = "/vaults/v_1/?note=bread.md";

function openMenu(state = LOGGED_IN, onOpenSettings?: () => void): HTMLElement {
	resetAccountForTests(state);
	render(<AccountButton locale="en" onOpenSettings={onOpenSettings} />);
	fireEvent.click(screen.getByRole("button", { name: "Account" }));
	return screen.getByTestId("account-menu");
}

function choose(row: string): void {
	fireEvent.click(within(openMenu()).getByText(row));
}

beforeEach(() => {
	vi.resetAllMocks();
	openHostedFront();
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.restoreAllMocks();
});

describe("the account button", () => {
	it("carries the person's initials", () => {
		resetAccountForTests(LOGGED_IN);
		render(<AccountButton locale="en" />);
		expect(screen.getByTestId("account-button")).toHaveTextContent("NL");
	});

	it("carries a plain figure for someone it doesn't know", () => {
		resetAccountForTests({ status: "ready", account: NO_ACCOUNT });
		render(<AccountButton locale="en" />);
		const button = screen.getByRole("button", { name: "Account" });
		expect(button).toHaveTextContent("");
		expect(button.querySelector("svg")).toBeInTheDocument();
	});

	it("is missing where there are no accounts", () => {
		resetAccountForTests({ status: "off", account: null });
		const { container } = render(<AccountButton locale="en" />);
		expect(container).toBeEmptyDOMElement();
	});

	it.each<[string, AccountState, string[]]>([
		[
			"someone with a plan",
			LOGGED_IN,
			["Account settings", "BillingTrial ends Jan 9", "Docs", "Log out"],
		],
		[
			"someone without one",
			{ status: "ready", account: { ...NORA, billing: null } },
			["Account settings", "Docs", "Log out"],
		],
		[
			"a visitor without an account",
			{ status: "ready", account: NO_ACCOUNT },
			["Log in", "Docs"],
		],
		[
			"someone whose session ended",
			{ status: "logged_out", account: NORA },
			["Log in", "Docs"],
		],
		[
			"someone it doesn't know yet",
			{ status: "unknown", account: null },
			["Docs"],
		],
	])("offers %s what fits", (_person, state, expected) => {
		const rows = within(openMenu(state)).getAllByRole("button");
		expect(rows.map((row) => row.textContent)).toEqual(expected);
	});

	it("says who is logged in, and who was", () => {
		const menu = openMenu({ status: "logged_out", account: NORA });
		expect(within(menu).getByText("Nora Lindqvist")).toBeInTheDocument();
		expect(within(menu).getByText("nora@example.com")).toBeInTheDocument();
	});

	it("doesn't repeat an address that already stands for the name", () => {
		const user = { id: "u_1", name: null, email: "ada@example.com" };
		const menu = openMenu({
			status: "ready",
			account: { ...NO_ACCOUNT, user: { ...user, github: null } },
		});
		expect(within(menu).getAllByText("ada@example.com")).toHaveLength(1);
	});
});

describe("the account menu", () => {
	it.each([
		["Account settings", "/account"],
		["Billing", "/billing"],
	])("leads to %s", (row, address) => {
		choose(row);
		expect(openPage).toHaveBeenCalledWith(address);
		expect(screen.queryByTestId("account-menu")).toBeNull();
	});

	it("leads back to the own vault first, in someone else's", () => {
		openHostedFront(SHARED_NOTE);
		const menu = openMenu();
		const [first] = within(menu).getAllByRole("button");
		expect(first).toHaveTextContent("Go to my vault");
		fireEvent.click(first);
		expect(openPage).toHaveBeenCalledWith("/");
	});

	it("has no way back for someone without a vault", () => {
		openHostedFront(SHARED_NOTE);
		const menu = openMenu({
			status: "ready",
			account: { ...NORA, vault: null },
		});
		expect(within(menu).queryByText("Go to my vault")).toBeNull();
	});

	it("opens the settings where no sidebar has a button for them", () => {
		const onOpenSettings = vi.fn();
		const menu = openMenu(LOGGED_IN, onOpenSettings);
		fireEvent.click(within(menu).getByText("Settings"));
		expect(onOpenSettings).toHaveBeenCalledOnce();
		expect(screen.queryByTestId("account-menu")).toBeNull();
	});

	it("opens the docs", () => {
		choose("Docs");
		expect(openExternalUrl).toHaveBeenCalledWith(TOLARIA_DOCS_URL);
	});

	it("leads to the log-in page", () => {
		const menu = openMenu({ status: "logged_out", account: NORA });
		fireEvent.click(within(menu).getByText("Log in"));
		expect(openLogIn).toHaveBeenCalledOnce();
	});
});

describe("logging out", () => {
	function unsent(count: number): void {
		vi.mocked(countOfflineEdits).mockResolvedValue(count);
	}

	it("happens at once when everything is sent", async () => {
		unsent(0);
		choose("Log out");
		await waitFor(() => expect(logOut).toHaveBeenCalledOnce());
		expect(screen.queryByTestId("log-out-dialog")).toBeNull();
	});

	it.each([
		[1, "1 change is saved only on this device. Logging out deletes it."],
		[2, "2 changes are saved only on this device. Logging out deletes them."],
	])("asks first with %i unsent", async (count, text) => {
		unsent(count);
		choose("Log out");
		expect(await screen.findByText(text)).toBeInTheDocument();
		expect(logOut).not.toHaveBeenCalled();
	});

	it("keeps the changes of someone who stays", async () => {
		unsent(2);
		choose("Log out");
		fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
		await waitFor(() =>
			expect(screen.queryByTestId("log-out-dialog")).toBeNull(),
		);
		expect(logOut).not.toHaveBeenCalled();
	});

	it("goes on for someone who says so", async () => {
		unsent(2);
		choose("Log out");
		const anyway = await screen.findByRole("button", {
			name: "Log out anyway",
		});
		fireEvent.click(anyway);
		expect(logOut).toHaveBeenCalledOnce();
		expect(anyway).toBeDisabled();
	});

	it("says that nothing changed when the front can't be reached, and tries again", async () => {
		unsent(0);
		vi.mocked(logOut).mockRejectedValueOnce(new Error("offline"));
		choose("Log out");
		expect(await screen.findByText("You’re still logged in")).toBeVisible();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await waitFor(() => expect(logOut).toHaveBeenCalledTimes(2));
	});
});
