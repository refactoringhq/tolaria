import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "../lib/i18n";
import type { VaultOption } from "./status-bar/types";
import { VaultAiAccessSettings } from "./VaultAiAccessSettings";

const trackEvent = vi.fn();
vi.mock("../lib/telemetry", () => ({
	trackEvent: (...args: unknown[]) => trackEvent(...args),
}));

const vaults: VaultOption[] = [
	{ label: "Work Notes", path: "/vaults/work" },
	{ label: "Personal Notes", path: "/vaults/personal", aiAccess: "off" },
];

function renderSettings(onUpdateWorkspaceIdentity = vi.fn()) {
	render(
		<VaultAiAccessSettings
			t={createTranslator("en")}
			vaults={vaults}
			onUpdateWorkspaceIdentity={onUpdateWorkspaceIdentity}
		/>,
	);
	return onUpdateWorkspaceIdentity;
}

describe("VaultAiAccessSettings", () => {
	beforeEach(() => {
		trackEvent.mockClear();
	});

	it("shows one AI access switch per vault, on unless the vault is off", () => {
		renderSettings();

		expect(screen.getByRole("switch", { name: "Work Notes" })).toBeChecked();
		expect(
			screen.getByRole("switch", { name: "Personal Notes" }),
		).not.toBeChecked();
	});

	it("turns AI access off and back on for one vault", () => {
		const onUpdateWorkspaceIdentity = renderSettings();

		fireEvent.click(screen.getByRole("switch", { name: "Work Notes" }));
		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith("/vaults/work", {
			aiAccess: "off",
		});

		fireEvent.click(screen.getByRole("switch", { name: "Personal Notes" }));
		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith("/vaults/personal", {
			aiAccess: "shared",
		});
	});

	it("records the chosen access level without vault names or paths", () => {
		renderSettings();

		fireEvent.click(screen.getByRole("switch", { name: "Work Notes" }));

		expect(trackEvent).toHaveBeenCalledWith("vault_ai_access_changed", {
			ai_access: "off",
		});
	});

	it("disables the switches when vault settings cannot be saved", () => {
		render(
			<VaultAiAccessSettings t={createTranslator("en")} vaults={vaults} />,
		);

		expect(screen.getByRole("switch", { name: "Work Notes" })).toBeDisabled();
	});
});
