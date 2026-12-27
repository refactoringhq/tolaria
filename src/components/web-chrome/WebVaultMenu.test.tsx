import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../../lib/account/account.testUtils";
import { resetAccountForTests } from "../../lib/account/accountStore";
import type { OwnVault } from "../../lib/account/accountTypes";
import { resetVaultDescriptionForTests } from "../../lib/account/vaultDescription";
import { resetSharingForTests } from "../../lib/sharing/sharingStore";
import {
	resetVaultAccessForTests,
	type SharedRole,
} from "../../lib/sharing/vaultAccess";
import { VaultMenuHarness } from "../sharing/vaultMenuHarness.testUtils";
import { TooltipProvider } from "../ui/tooltip";

const TOMAS = {
	userId: "u_tomas",
	name: "Tomas Weber",
	email: "tomas@example.com",
	github: null,
};

function renderMenu(onExport = () => {}) {
	render(<VaultMenuHarness onExport={onExport} />, {
		wrapper: TooltipProvider,
	});
	return screen.getByTestId("status-vault-trigger");
}

function rowsOf(trigger: HTMLElement): (string | null)[] {
	fireEvent.click(trigger);
	const menu = screen.getByTestId("vault-menu-popover");
	return within(menu)
		.getAllByRole("button")
		.map((row) => row.textContent);
}

function ownVault(kind: OwnVault["kind"]): void {
	openHostedFront();
	const vault: OwnVault = { ...NORA.vault, kind } as OwnVault;
	resetAccountForTests({ status: "ready", account: { ...NORA, vault } });
	resetSharingForTests({
		status: "available",
		vaultId: vault.id,
		outgoing: [],
		incoming: [],
		seats: null,
		links: [],
	});
}

function sharedVault(role: SharedRole): void {
	const access = { subject: "u_nora", grants: [{ scope: "a.md", role }] };
	stubFront({
		"/api/vaults/v_9": () =>
			Response.json({ vault: { id: "v_9", name: "Garden" }, owner: TOMAS }),
		"https://front.test/v1/vault": () => Response.json({ access }),
	});
	openHostedFront("/vaults/v_9/");
	resetAccountForTests({ status: "ready", account: NORA });
	resetVaultAccessForTests({ kind: "shared", access });
}

afterEach(() => {
	leaveHostedFront();
	resetAccountForTests();
	resetSharingForTests();
	resetVaultAccessForTests();
	resetVaultDescriptionForTests();
	vi.restoreAllMocks();
});

describe("the vault menu in the browser", () => {
	it.each<[OwnVault["kind"], string]>([
		["cloud", "Tolaria Cloud"],
		["github", "GitHub"],
	])("offers the owner everything about a %s vault", (kind, detail) => {
		ownVault(kind);
		expect(rowsOf(renderMenu())).toEqual([
			`Nora’s vault${detail}`,
			"Shared with me",
			"Share vault…",
			"Export as .zip",
			"Rename vault…",
		]);
	});

	it("starts the export and closes", () => {
		ownVault("cloud");
		const onExport = vi.fn();
		rowsOf(renderMenu(onExport));
		fireEvent.click(screen.getByText("Export as .zip"));
		expect(onExport).toHaveBeenCalledOnce();
		expect(screen.queryByTestId("vault-menu-popover")).toBeNull();
	});

	it("shows the new name once the vault is renamed", async () => {
		ownVault("cloud");
		stubFront({
			"/api/vaults/v_nora": () =>
				Response.json({ vault: { id: "v_nora", name: "Studio" } }),
		});
		const trigger = renderMenu();
		rowsOf(trigger);
		fireEvent.click(screen.getByText("Rename vault…"));
		fireEvent.change(await screen.findByLabelText("Name"), {
			target: { value: "Studio" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Rename" }));
		await waitFor(() => expect(trigger).toHaveTextContent("Studio"));
		expect(screen.queryByTestId("rename-vault-dialog")).toBeNull();
	});

	it.each<[SharedRole, string]>([
		["editor", "Can edit"],
		["viewer", "Can view"],
	])("says whose vault it is and what a %s may do", async (role, words) => {
		sharedVault(role);
		const trigger = renderMenu();
		await waitFor(() => expect(trigger).toHaveTextContent("Garden"));
		expect(screen.getByTestId("status-shared-role")).toHaveTextContent(
			`Shared by Tomas Weber · ${words}`,
		);
		expect(rowsOf(trigger)).toEqual([`Garden${words}`, "Shared with me"]);
	});
});
