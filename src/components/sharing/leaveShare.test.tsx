import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { NO_ACCOUNT, NORA } from "../../lib/account/account.testUtils";
import { openPage } from "../../lib/account/accountPages";
import { resetAccountForTests } from "../../lib/account/accountStore";
import { resetLeavingShareForTests } from "../../lib/sharing/leavingShare";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { resetSharingForTests } from "../../lib/sharing/sharingStore";
import {
	getVaultAccess,
	reportAccessDenied,
	resetVaultAccessForTests,
} from "../../lib/sharing/vaultAccess";
import { trackEvent } from "../../lib/telemetry";
import { TooltipProvider } from "../ui/tooltip";
import { available, shareApi } from "./shareDialog.testUtils";
import { VaultMenuHarness } from "./vaultMenuHarness.testUtils";

// TOL-675: whoever was given a note or a vault can give it up themselves.

vi.mock("../../lib/account/accountPages", () => ({
	openLogIn: vi.fn(),
	openPage: vi.fn(),
}));
vi.mock("../../lib/telemetry", () => ({ trackEvent: vi.fn() }));

type RemoteWindow = {
	TOLARIA_REMOTE_URL?: string;
	TOLARIA_REMOTE_TOKEN?: string;
};

const LUCA = { userId: "u_lu", email: null, github: "luca" };
const TEA: IncomingShare = {
	id: "s_tea",
	vaultId: "v_9",
	scope: "ideas/tea.md",
	role: "viewer",
	owner: LUCA,
	title: "Tea",
	vault: { name: "Kitchen" },
};
const KITCHEN: IncomingShare = {
	...TEA,
	id: "s_kitchen",
	scope: "*",
	role: "editor",
	title: null,
};

/** Whether the server of the vault this page shows still lets the person in. */
let letIn = true;

function takeBack(): Response {
	letIn = false;
	return Response.json({ revoked: true, live: 0 });
}

function answerAccess(): Response {
	const state = getVaultAccess();
	return letIn && state.kind === "shared"
		? Response.json({ access: state.access })
		: new Response("", { status: 404 });
}

/** The share API of somebody who was given these, until they give one up. */
function given(
	shares: readonly IncomingShare[],
	answer: () => Response = takeBack,
): ReturnType<typeof shareApi> {
	resetSharingForTests(available({ incoming: [...shares] }));
	const deletions = shares.map(({ id }): [string, () => Response] => [
		`DELETE /api/shares/${id}`,
		answer,
	]);
	return shareApi({
		"GET /api/shares/incoming": () => Response.json({ shares }),
		"GET https://front.test/v1/vault": answerAccess,
		...Object.fromEntries(deletions),
	});
}

function givenUp(fetch: ReturnType<typeof shareApi>): string[] {
	return fetch.mock.calls
		.filter(([, init]) => init?.method === "DELETE")
		.map(([address]) => String(address));
}

function renderVaultMenu(): void {
	render(
		<TooltipProvider>
			<VaultMenuHarness />
		</TooltipProvider>,
	);
	fireEvent.click(screen.getByTestId("status-vault-trigger"));
}

/** Opens the menu of what is called `name` in "Shared with me" and picks "Leave…". */
async function askInSharedWithMe(name: string): Promise<HTMLElement> {
	renderVaultMenu();
	fireEvent.click(screen.getByTestId("vault-menu-shared-with-me"));
	await screen.findByTestId("shared-with-me-list");
	fireEvent.pointerDown(
		screen.getByRole("button", { name: `More actions for ${name}` }),
		{ button: 0, ctrlKey: false, pointerType: "mouse" },
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: "Leave…" }));
	return screen.findByTestId("leave-share-dialog");
}

// Closing the dialog can remount the list. Check the current node on each retry.
async function expectEmptyShareList(): Promise<void> {
	await waitFor(() =>
		expect(screen.getByTestId("shared-with-me-empty")).toBeVisible(),
	);
}

function confirm(): void {
	fireEvent.click(screen.getByRole("button", { name: "Leave" }));
}

/** The page of somebody else's vault, as its server lets the person in. */
function openTheirVault(scope: string): void {
	window.history.replaceState(null, "", "/vaults/v_9/");
	resetVaultAccessForTests({
		kind: "shared",
		access: { subject: "u_1", grants: [{ scope, role: "editor" }] },
	});
}

beforeAll(() => {
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.releasePointerCapture ??= () => {};
});

beforeEach(() => {
	vi.clearAllMocks();
	letIn = true;
	Object.assign(window as RemoteWindow, {
		TOLARIA_REMOTE_URL: "https://front.test",
		TOLARIA_REMOTE_TOKEN: "via-front",
	});
	resetAccountForTests({ status: "ready", account: NORA });
});

afterEach(() => {
	vi.unstubAllGlobals();
	delete (window as RemoteWindow).TOLARIA_REMOTE_URL;
	delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN;
	window.history.replaceState(null, "", "/");
	resetAccountForTests();
	resetLeavingShareForTests();
	resetSharingForTests();
	resetVaultAccessForTests();
});

describe("leaving something from “Shared with me”", () => {
	it("says what that means, gives it up and takes it off the list", async () => {
		const fetch = given([TEA]);
		const question = await askInSharedWithMe("Tea");
		expect(question).toHaveAccessibleName("Leave “Tea”?");
		expect(question).toHaveAccessibleDescription(
			"You’ll no longer be able to open it, unless @luca shares it with you again.",
		);
		expect(givenUp(fetch)).toEqual([]);

		confirm();
		await expectEmptyShareList();
		expect(screen.queryByTestId("leave-share-dialog")).toBeNull();
		expect(givenUp(fetch)).toEqual(["/api/shares/s_tea"]);
		expect(trackEvent).toHaveBeenLastCalledWith("share_left", {
			scope: "note",
		});
		expect(openPage).not.toHaveBeenCalled();
	});

	it("changes nothing when the person thinks better of it", async () => {
		const fetch = given([TEA]);
		await askInSharedWithMe("Tea");
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		await waitFor(() =>
			expect(screen.queryByTestId("leave-share-dialog")).toBeNull(),
		);
		expect(givenUp(fetch)).toEqual([]);
		expect(screen.getByTestId("shared-with-me-item")).toHaveTextContent("Tea");
	});

	it("says so when it didn't work, and works on the next try", async () => {
		let broken = true;
		const answer = () =>
			broken
				? Response.json({ error: { code: "internal" } }, { status: 500 })
				: takeBack();
		const fetch = given([TEA], answer);
		const question = await askInSharedWithMe("Tea");
		confirm();
		expect(await within(question).findByRole("alert")).toHaveTextContent(
			"That didn't work.",
		);
		expect(trackEvent).not.toHaveBeenCalled();

		broken = false;
		confirm();
		await expectEmptyShareList();
		expect(givenUp(fetch)).toHaveLength(2);
	});

	it("takes what its owner has ended meanwhile for left", async () => {
		const gone = () =>
			Response.json({ error: { code: "not_found" } }, { status: 404 });
		given([TEA], gone);
		await askInSharedWithMe("Tea");
		confirm();
		await expectEmptyShareList();
	});

	it("doesn't promise that a note is gone while its vault is shared as well", async () => {
		given([TEA, KITCHEN]);
		expect(await askInSharedWithMe("Tea")).toHaveAccessibleDescription(
			"Its vault is shared with you as well, so you’ll still find the note there.",
		);
	});

	it("names nobody when the server doesn't say whose it is", async () => {
		given([{ ...TEA, owner: null }]);
		expect(await askInSharedWithMe("Tea")).toHaveAccessibleDescription(
			"You’ll no longer be able to open it, unless its owner shares it with you again.",
		);
	});
});

describe("leaving the vault this page shows", () => {
	async function leaveFromTheMenu(): Promise<void> {
		fireEvent.click(screen.getByRole("button", { name: "Leave vault…" }));
		expect(
			await screen.findByTestId("leave-share-dialog"),
		).toHaveAccessibleName("Leave “Kitchen”?");
		confirm();
		await waitFor(() => expect(openPage).toHaveBeenCalled());
	}

	it("ends in the person's own vault", async () => {
		const fetch = given([TEA, KITCHEN]);
		openTheirVault("*");
		renderVaultMenu();
		await leaveFromTheMenu();
		expect(givenUp(fetch)).toEqual(["/api/shares/s_kitchen"]);
		expect(openPage).toHaveBeenCalledExactlyOnceWith("/");
		expect(trackEvent).toHaveBeenLastCalledWith("share_left", {
			scope: "vault",
		});
	});

	it("ends at what else is shared for somebody without a vault", async () => {
		resetAccountForTests({
			status: "ready",
			account: { ...NO_ACCOUNT, user: NORA.user },
		});
		given([KITCHEN]);
		openTheirVault("*");
		renderVaultMenu();
		await leaveFromTheMenu();
		expect(openPage).toHaveBeenCalledExactlyOnceWith("/shared");
	});

	it("isn't told as somebody else's decision while the page closes", async () => {
		given([KITCHEN]);
		openTheirVault("*");
		renderVaultMenu();
		await leaveFromTheMenu();
		act(reportAccessDenied);
		await waitFor(() => expect(getVaultAccess().kind).toBe("revoked"));
		expect(screen.getByTestId("leave-share-dialog")).toBeVisible();
		expect(screen.queryByTestId("access-revoked-dialog")).toBeNull();
	});

	it.each([
		["the own vault", () => {}],
		["a single note of it", () => openTheirVault(TEA.scope)],
	])("isn't offered for %s", (_, openThePage) => {
		given([TEA]);
		openThePage();
		renderVaultMenu();
		expect(screen.getByTestId("vault-menu-shared-with-me")).toBeVisible();
		expect(screen.queryByRole("button", { name: "Leave vault…" })).toBeNull();
	});
});
