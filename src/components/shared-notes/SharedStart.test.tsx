import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import {
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import { openLogIn, openPage } from "../../lib/account/accountPages";
import { isSharedListOpen } from "../../lib/sharing/sharedList";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { SharedStart } from "./SharedStart";
import { leaveSharedNotes, shared } from "./sharedNotes.testUtils";

vi.mock("../../lib/account/accountPages", () => ({
	openLogIn: vi.fn(),
	openPage: vi.fn(),
}));

const replace = vi.fn();
const WHOLE = shared({ scope: ACCESS_VAULT_SCOPE, vaultId: "v_2" });

/** `/shared` for someone the front answers like this. */
function openShared(
	incoming: () => Response,
	account: () => Response = () => Response.json({ ...NORA, vault: null }),
) {
	openHostedFront("/shared");
	vi.stubGlobal("location", {
		...window.location,
		pathname: "/shared",
		replace,
	});
	const fetch = stubFront({
		"/api/shares/incoming": incoming,
		"/api/account": account,
	});
	render(<SharedStart />);
	return fetch;
}

function sharing(...shares: IncomingShare[]): () => Response {
	return () => Response.json({ shares });
}

beforeEach(() => vi.clearAllMocks());

afterEach(leaveSharedNotes);

describe("where people without a vault of their own arrive", () => {
	it("opens the first note, with everything that was shared beside it", async () => {
		openShared(sharing(WHOLE, shared()));
		await waitFor(() =>
			expect(replace).toHaveBeenCalledWith(
				`${window.location.origin}/vaults/v_1/?note=recipes%2Fbread.md`,
			),
		);
		expect(isSharedListOpen()).toBe(true);
		expect(screen.queryByTestId("shared-start")).toBeNull();
	});

	it("opens a whole vault when no single note was shared", async () => {
		openShared(sharing(WHOLE));
		await waitFor(() =>
			expect(replace).toHaveBeenCalledWith(
				`${window.location.origin}/vaults/v_2/`,
			),
		);
	});

	it("offers a vault of their own to someone with nothing shared", async () => {
		openShared(sharing());
		fireEvent.click(
			await screen.findByRole("button", { name: "Create your own vault" }),
		);
		expect(openPage).toHaveBeenCalledWith("/onboarding");
		expect(
			screen.getByText("Nothing has been shared with you yet."),
		).toBeVisible();
	});

	it("leads someone who has a vault back to it", async () => {
		openShared(sharing(), () => Response.json(NORA));
		fireEvent.click(
			await screen.findByRole("button", { name: "Go to my vault" }),
		);
		expect(openPage).toHaveBeenCalledWith("/");
	});

	it("asks someone who isn't logged in to log in, and comes back here", async () => {
		const refused = () => new Response("", { status: 401 });
		openShared(refused, refused);
		await waitFor(() => expect(openLogIn).toHaveBeenCalled());
		expect(screen.queryByTestId("shared-start")).toBeNull();
	});

	it("offers to try again when the server is in trouble, instead of logging in", async () => {
		let answer = () => new Response("", { status: 503 });
		openShared(() => answer());
		const again = await screen.findByRole("button", { name: "Try again" });
		expect(openLogIn).not.toHaveBeenCalled();

		answer = sharing(shared());
		fireEvent.click(again);
		await waitFor(() => expect(replace).toHaveBeenCalledOnce());
	});
});
