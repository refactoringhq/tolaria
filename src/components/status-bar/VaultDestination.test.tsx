import { invoke } from "@tauri-apps/api/core";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { VaultDestination } from "./VaultDestination";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../mock-tauri", () => ({ isTauri: () => true }));

it.each([
	[null, "Local only"],
	["github.com", "GitHub"],
	["codeberg.org", "Codeberg"],
	["forge.example", "forge.example"],
])("shows the configured destination for %s", async (host, label) => {
	vi.mocked(invoke).mockResolvedValueOnce(host);
	render(<VaultDestination path="/demo" locale="en" />);
	expect(await screen.findByText(label)).toBeVisible();
	expect(invoke).toHaveBeenCalledWith("vault_git_host", { vaultPath: "/demo" });
});

it("does not claim local storage on lookup failure", async () => {
	vi.mocked(invoke).mockRejectedValueOnce(new Error("Unavailable"));
	render(<VaultDestination path="/missing" locale="en" />);
	await vi
		.mocked(invoke)
		.mock.results.at(-1)
		?.value.catch(() => undefined);
	expect(screen.queryByText("Local only")).toBeNull();
});
