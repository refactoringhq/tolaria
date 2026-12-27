import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { VaultOption } from "./types";
import { VaultMenu } from "./VaultMenu";
import { vaultLabelAt } from "./vaultLabel";
import type { VaultMenuProps } from "./vaultMenuTypes";

const MAIN: VaultOption = {
	label: "Main Vault",
	path: "/Users/luca/Laputa",
	alias: "main",
	mounted: true,
};
const WORK: VaultOption = {
	label: "Work Vault",
	path: "/Users/luca/Work",
	alias: "work",
	mounted: false,
};

function renderMenu(props: Partial<VaultMenuProps> = {}) {
	render(
		<VaultMenu
			vaults={[MAIN, WORK]}
			vaultPath={MAIN.path}
			onSwitchVault={vi.fn()}
			{...props}
		/>,
		{ wrapper: TooltipProvider },
	);
	return screen.getByRole("button", { name: "Switch vault" });
}

function openMenu(props: Partial<VaultMenuProps> = {}) {
	const trigger = renderMenu(props);
	fireEvent.click(trigger);
	return trigger;
}

function includeCheckbox(vault: VaultOption) {
	return screen.getByRole("checkbox", {
		name: `Include ${vault.label} in the unified graph`,
	});
}

describe("the vault's name", () => {
	it("is the open vault's", () => {
		expect(renderMenu()).toHaveTextContent("Main Vault");
	});

	it("falls back to a plain word for a vault that is not in the list", () => {
		expect(renderMenu({ vaultPath: "/unknown/path" })).toHaveTextContent(
			/^Vault$/,
		);
	});

	it("is the folder's name when a Windows path was saved as the label", () => {
		const path = String.raw`C:\Users\mabachan\Documents\My Vault`;
		expect(vaultLabelAt([{ label: path, path }], path, "en")).toBe("My Vault");
	});
});

describe("the vault menu", () => {
	it("lists the vaults and switches to the chosen one", () => {
		const onSwitchVault = vi.fn();
		openMenu({ onSwitchVault });

		fireEvent.click(screen.getByText("Work Vault"));

		expect(onSwitchVault).toHaveBeenCalledWith(WORK.path);
	});

	it("closes with a click on its trigger or outside", () => {
		const trigger = openMenu();
		expect(screen.getByText("Work Vault")).toBeInTheDocument();
		fireEvent.click(trigger);
		expect(screen.queryByText("Work Vault")).not.toBeInTheDocument();

		fireEvent.click(trigger);
		expect(screen.getByText("Work Vault")).toBeInTheDocument();
		fireEvent.keyDown(document.activeElement ?? document.body, {
			key: "Escape",
		});
		expect(screen.queryByText("Work Vault")).not.toBeInTheDocument();
	});

	it("opens a vault in a separate app window with its configured accent color", async () => {
		const openVaultWindow = vi.fn();
		window.__mockHandlers = {
			...window.__mockHandlers,
			open_vault_in_new_window: openVaultWindow,
		};
		openMenu({ vaults: [MAIN, { ...WORK, color: "red" }] });

		fireEvent.click(
			screen.getByRole("button", { name: "Open Work Vault in a new window" }),
		);

		await vi.waitFor(() => {
			expect(openVaultWindow).toHaveBeenCalledWith({
				vaultPath: WORK.path,
				vaultColor: "red",
			});
		});
	});

	it.each<[keyof VaultMenuProps, string]>([
		["onCreateEmptyVault", "Create empty vault"],
		["onOpenLocalFolder", "Open local folder"],
		["onCloneVault", "Clone Git repo"],
		["onCloneGettingStarted", "Clone Getting Started Vault"],
	])("offers %s as “%s” and closes once it is chosen", (action, label) => {
		const run = vi.fn();
		openMenu({ [action]: run });

		fireEvent.click(screen.getByText(label));

		expect(run).toHaveBeenCalledOnce();
		expect(screen.queryByText(label)).not.toBeInTheDocument();
	});
});

describe("removing a vault from the list", () => {
	it("is a hover-revealed action at the far right of each removable vault", () => {
		openMenu({ onRemoveVault: vi.fn() });

		const item = screen.getByTestId("vault-menu-item-Work Vault");
		const remove = screen.getByRole("button", {
			name: "Remove Work Vault from list",
		});
		const open = screen.getByRole("button", {
			name: "Open Work Vault in a new window",
		});

		expect(item.lastElementChild).toBe(remove);
		expect(
			open.compareDocumentPosition(remove) & Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(remove).toHaveClass(
			"pointer-events-none",
			"group-hover:opacity-100",
			"group-focus-within:opacity-100",
		);
	});

	it("asks first", () => {
		const onRemoveVault = vi.fn();
		openMenu({ onRemoveVault });

		fireEvent.click(
			screen.getByRole("button", { name: "Remove Work Vault from list" }),
		);
		expect(onRemoveVault).not.toHaveBeenCalled();
		expect(screen.getByTestId("confirm-delete-dialog")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Remove vault" }));

		expect(onRemoveVault).toHaveBeenCalledWith(WORK.path);
	});
});

describe("several vaults in one window", () => {
	it("has no mount controls before the user turns it on", () => {
		openMenu({ onUpdateWorkspaceIdentity: vi.fn() });

		expect(
			screen.queryByTestId("vault-menu-manage-vaults"),
		).not.toBeInTheDocument();
		expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
	});

	it("mounts a vault without switching to it, and keeps the menu open", () => {
		const onSwitchVault = vi.fn();
		const onUpdateWorkspaceIdentity = vi.fn();
		openMenu({
			multiWorkspaceEnabled: true,
			onSwitchVault,
			onUpdateWorkspaceIdentity,
		});

		fireEvent.click(includeCheckbox(WORK));

		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith(WORK.path, {
			mounted: true,
		});
		expect(onSwitchVault).not.toHaveBeenCalled();
		expect(screen.getByText("Work Vault")).toBeInTheDocument();
	});

	it("shows the open vault's real mount state so a stale unmounted default can be repaired", () => {
		openMenu({
			multiWorkspaceEnabled: true,
			onUpdateWorkspaceIdentity: vi.fn(),
			vaults: [{ ...MAIN, mounted: false }, WORK],
		});

		expect(includeCheckbox(MAIN)).not.toBeChecked();
		expect(includeCheckbox(MAIN)).toBeEnabled();
	});

	it("sets the default vault instead of switching", () => {
		const onSetDefaultWorkspace = vi.fn();
		const onSwitchVault = vi.fn();
		openMenu({
			defaultWorkspacePath: MAIN.path,
			multiWorkspaceEnabled: true,
			onSetDefaultWorkspace,
			onSwitchVault,
			onUpdateWorkspaceIdentity: vi.fn(),
		});

		fireEvent.click(screen.getByText("Work Vault"));

		expect(onSetDefaultWorkspace).toHaveBeenCalledWith(WORK.path);
		expect(onSwitchVault).not.toHaveBeenCalled();
	});

	it("moves the default to another included vault before unmounting it", () => {
		const onSetDefaultWorkspace = vi.fn();
		const onUpdateWorkspaceIdentity = vi.fn();
		openMenu({
			defaultWorkspacePath: MAIN.path,
			multiWorkspaceEnabled: true,
			onSetDefaultWorkspace,
			onUpdateWorkspaceIdentity,
			vaults: [MAIN, { ...WORK, mounted: true }],
		});

		fireEvent.click(includeCheckbox(MAIN));

		expect(onSetDefaultWorkspace).toHaveBeenCalledWith(WORK.path);
		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith(MAIN.path, {
			mounted: false,
		});
	});

	it("widens for the vaults' badges, default and settings", () => {
		const onOpenVaultSettings = vi.fn();
		const trigger = openMenu({
			multiWorkspaceEnabled: true,
			onOpenVaultSettings,
			onUpdateWorkspaceIdentity: vi.fn(),
			vaults: [
				{ ...MAIN, color: "purple" },
				{ ...WORK, color: "green" },
			],
		});

		expect(screen.getByTestId("vault-menu-popover")).toHaveStyle({
			width: "340px",
		});
		const main = within(screen.getByTestId("vault-menu-item-Main Vault"));
		const isDefault = main.getByTestId("vault-menu-default-label");
		const badge = main.getByTestId("vault-menu-workspace-badge-Main Vault");
		expect(isDefault).toHaveTextContent("Default");
		expect(badge).toHaveTextContent("MV");
		expect(
			isDefault.compareDocumentPosition(badge) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(
			screen
				.getByTestId("vault-menu-workspace-badge-Work Vault")
				.getAttribute("style"),
		).toContain("border-color: var(--accent-green)");

		fireEvent.click(screen.getByRole("button", { name: "Manage vaults" }));
		expect(onOpenVaultSettings).toHaveBeenCalledOnce();
		expect(trigger).toHaveAttribute("aria-expanded", "false");
	});
});
