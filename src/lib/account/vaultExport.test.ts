import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "./account.testUtils";
import { resetAccountForTests } from "./accountStore";
import { downloadVaultZip } from "./vaultExport";

/** A link's own `click`, so that nothing is really downloaded. */
function watchClicks() {
	const links = Object.getPrototypeOf(document.createElement("a"));
	return vi.spyOn(links, "click").mockImplementation(() => undefined);
}

beforeEach(() => {
	openHostedFront();
	resetAccountForTests({ status: "ready", account: NORA });
});

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	vi.restoreAllMocks();
});

describe("exporting the vault", () => {
	it("downloads the zip for someone who is logged in", async () => {
		stubFront({ "/api/account": () => Response.json(NORA) });
		const click = watchClicks();

		await expect(downloadVaultZip()).resolves.toBe(true);
		const link = click.mock.contexts.at(0);
		expect(link).toHaveAttribute("href", "/api/vaults/export/zip");
		expect(link).toHaveAttribute("download");
	});

	it("never saves the log-in page as the zip", async () => {
		stubFront({ "/api/account": () => new Response("", { status: 401 }) });
		const click = watchClicks();

		await expect(downloadVaultZip()).resolves.toBe(false);
		expect(click).not.toHaveBeenCalled();
	});
});
