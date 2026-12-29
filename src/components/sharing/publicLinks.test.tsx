import {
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
import type { ShareLink } from "../../lib/sharing/shareLinksApi";
import { resetSharingForTests } from "../../lib/sharing/sharingStore";
import { TooltipProvider } from "../ui/tooltip";
import {
	available,
	bodiesSent,
	chooseOption,
	NOTE,
	openShareDialog,
	shareApi,
	TITLE,
} from "./shareDialog.testUtils";
import { VaultMenuHarness } from "./vaultMenuHarness.testUtils";

// TOL-674: the vault's Share dialog lists every public link, so that the owner finds the notes
// anyone can open, and changes or ends that there.

type RemoteWindow = {
	TOLARIA_REMOTE_URL?: string;
	TOLARIA_REMOTE_TOKEN?: string;
};

const PLAN: ShareLink = {
	id: "l_plan",
	scope: NOTE,
	title: TITLE,
	role: "editor",
	url: "https://front.test/links/plan.abc/",
};
/** The front end didn't know what the note was called. */
const BREAD: ShareLink = {
	id: "l_bread",
	scope: "recipes/Bread.md",
	title: null,
	role: "viewer",
	url: "https://front.test/links/bread.abc/",
};

beforeAll(() => {
	Element.prototype.hasPointerCapture ??= () => false;
	Element.prototype.releasePointerCapture ??= () => {};
});

beforeEach(() => {
	Object.assign(window as RemoteWindow, {
		TOLARIA_REMOTE_URL: "https://front.test",
		TOLARIA_REMOTE_TOKEN: "via-front",
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	delete (window as RemoteWindow).TOLARIA_REMOTE_URL;
	delete (window as RemoteWindow).TOLARIA_REMOTE_TOKEN;
	resetSharingForTests();
});

async function openVaultSharing(...links: ShareLink[]): Promise<HTMLElement> {
	resetSharingForTests(available({ links }));
	render(
		<TooltipProvider>
			<VaultMenuHarness />
		</TooltipProvider>,
	);
	fireEvent.click(screen.getByTestId("status-vault-trigger"));
	fireEvent.click(screen.getByTestId("vault-menu-share-vault"));
	return screen.findByTestId("public-links");
}

function rowOf(name: string): HTMLElement {
	const row = screen
		.getAllByTestId("public-link")
		.find((candidate) => candidate.textContent?.includes(name));
	if (!row) throw new Error(`No link to ${name}`);
	return row;
}

async function pick(name: string, action: string): Promise<void> {
	fireEvent.pointerDown(
		within(rowOf(name)).getByRole("button", { name: `Public link to ${name}` }),
		{ button: 0, ctrlKey: false, pointerType: "mouse" },
	);
	fireEvent.click(await screen.findByRole("menuitem", { name: action }));
}

describe("the public links of a vault", () => {
	it("lists every note anyone can open, by title, with what they can do", async () => {
		shareApi();
		const list = await openVaultSharing(PLAN, BREAD);

		expect(list).toHaveAccessibleName("Public links");
		const rows = screen.getAllByTestId("public-link");
		expect(rows.map((row) => row.textContent)).toEqual([
			"BreadAnyone with the linkCan view",
			"The planAnyone with the linkCan edit",
		]);
		expect(
			within(rowOf(TITLE)).getByRole("combobox", {
				name: "What anyone with the link to The plan can do",
			}),
		).toBeInTheDocument();
	});

	it("says so when no note has one", async () => {
		shareApi();
		const list = await openVaultSharing();

		expect(list).toHaveTextContent("None of your notes has a public link.");
		expect(screen.queryByTestId("public-link")).toBeNull();
	});

	it("changes what a link allows, for its own note", async () => {
		const fetch = shareApi({
			"POST /api/links": () =>
				Response.json({ link: { ...BREAD, title: "Bread", role: "editor" } }),
		});
		await openVaultSharing(PLAN, BREAD);

		chooseOption(within(rowOf("Bread")).getByRole("combobox"), "Can edit");

		await waitFor(() => expect(rowOf("Bread")).toHaveTextContent("Can edit"));
		expect(bodiesSent(fetch, "POST")).toEqual([
			{ path: BREAD.scope, title: "Bread", role: "editor" },
		]);
		expect(screen.getAllByTestId("public-link")).toHaveLength(2);
		expect(screen.queryByTestId("share-link-status")).toBeNull();
	});

	it("turns one off, says so and leaves the others alone", async () => {
		const fetch = shareApi({
			"DELETE /api/links/l_plan": () => Response.json({ revoked: true }),
		});
		await openVaultSharing(PLAN, BREAD);

		await pick(TITLE, "Turn off link");

		expect(await screen.findByTestId("share-link-status")).toHaveTextContent(
			"Link turned off. Anyone using it lost access.",
		);
		expect(
			screen.getAllByTestId("public-link").map((row) => row.textContent),
		).toEqual(["BreadAnyone with the linkCan view"]);
		expect(bodiesSent(fetch, "DELETE")).toHaveLength(1);
	});

	it("copies a link and opens it in a tab of its own", async () => {
		shareApi();
		const writeText = vi.fn(async () => {});
		const open = vi.fn();
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		vi.stubGlobal("open", open);
		await openVaultSharing(PLAN, BREAD);

		await pick("Bread", "Copy link");
		expect(await screen.findByTestId("share-link-status")).toHaveTextContent(
			"Link copied.",
		);
		expect(writeText).toHaveBeenCalledWith(BREAD.url);

		await pick(TITLE, "Open link");
		await waitFor(() => expect(open).toHaveBeenCalledWith(PLAN.url, "_blank"));
	});

	it("keeps a link that couldn't be turned off, and says why", async () => {
		shareApi({
			"DELETE /api/links/l_plan": () =>
				Response.json({ error: { code: "rate_limited" } }, { status: 429 }),
		});
		await openVaultSharing(PLAN);

		await pick(TITLE, "Turn off link");

		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Too many invitations in a row. Try again in a minute.",
		);
		expect(rowOf(TITLE)).toHaveTextContent("Can edit");
	});

	it("is not in a note's dialog, until the owner switches to the entire vault", async () => {
		shareApi();
		await openShareDialog(available({ links: [PLAN, BREAD] }));
		expect(screen.getByTestId("share-link-section")).toBeInTheDocument();
		expect(screen.queryByTestId("public-links")).toBeNull();

		chooseOption(screen.getByTestId("share-scope"), "Entire vault");

		expect(screen.getAllByTestId("public-link")).toHaveLength(2);
		expect(screen.queryByTestId("share-link-section")).toBeNull();
	});
});
