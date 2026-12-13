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
	{ label: "Research Notes", path: "/vaults/research", aiAccess: "isolated" },
	{ label: "Personal Notes", path: "/vaults/personal", aiAccess: "off" },
];

function installPointerCapturePolyfill() {
	HTMLElement.prototype.hasPointerCapture ??= () => false;
	HTMLElement.prototype.setPointerCapture ??= () => {};
	HTMLElement.prototype.releasePointerCapture ??= () => {};
}

function accessControl(vaultLabel: string) {
	return screen.getByRole("combobox", { name: vaultLabel });
}

function chooseAccess(vaultLabel: string, level: string) {
	fireEvent.pointerDown(accessControl(vaultLabel), {
		button: 0,
		pointerType: "mouse",
	});
	fireEvent.click(screen.getByRole("option", { name: level }));
}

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
		installPointerCapturePolyfill();
		trackEvent.mockClear();
	});

	it("shows each vault's AI access level, shared unless set otherwise", () => {
		renderSettings();

		expect(accessControl("Work Notes")).toHaveTextContent("Shared");
		expect(accessControl("Research Notes")).toHaveTextContent("Isolated");
		expect(accessControl("Personal Notes")).toHaveTextContent("Off");
	});

	it("saves the level chosen for one vault", () => {
		const onUpdateWorkspaceIdentity = renderSettings();

		chooseAccess("Work Notes", "Isolated");
		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith("/vaults/work", {
			aiAccess: "isolated",
		});

		chooseAccess("Personal Notes", "Shared");
		expect(onUpdateWorkspaceIdentity).toHaveBeenCalledWith("/vaults/personal", {
			aiAccess: "shared",
		});
	});

	it("records the chosen access level without vault names or paths", () => {
		renderSettings();

		chooseAccess("Work Notes", "Off");

		expect(trackEvent).toHaveBeenCalledWith("vault_ai_access_changed", {
			ai_access: "off",
		});
	});

	it("disables the controls when vault settings cannot be saved", () => {
		render(
			<VaultAiAccessSettings t={createTranslator("en")} vaults={vaults} />,
		);

		expect(accessControl("Work Notes")).toBeDisabled();
	});
});
