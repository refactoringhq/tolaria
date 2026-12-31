import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";
import { buildFixtureManifest, stubCatalogFetch } from "./fixtureManifest.ts";

describe("Tolaria Live Interactive UI Catalog App", () => {
	beforeEach(() => {
		window.history.replaceState(null, "", "/?platform=desktop&view=flows");
		stubCatalogFetch(
			buildFixtureManifest(["desktop.commands.create-note", "account.menu"]),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		window.localStorage.clear();
	});

	it("renders live interactive frames by default across Flows, Screens, Components, and Recent", async () => {
		render(<App />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Four-panel workspace" }),
			).toBeInTheDocument(),
		);

		const iframe = screen.getByTestId("live-stage-iframe") as HTMLIFrameElement;
		expect(iframe.getAttribute("src")).toContain(
			"./sandbox.html?scenario=desktop.workspace.default",
		);

		fireEvent.keyDown(window, { key: "ArrowRight" });
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Vault switcher menu" }),
			).toBeInTheDocument(),
		);

		fireEvent.click(screen.getByTestId("platform-tab-web"));
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Account menu" }),
			).toBeInTheDocument(),
		);

		fireEvent.click(screen.getByTestId("view-tab-screens"));
		expect(screen.getByText("1. Account & Vault Menu")).toBeInTheDocument();

		fireEvent.click(screen.getByTestId("view-tab-components"));
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Button" }),
			).toBeInTheDocument(),
		);

		fireEvent.click(screen.getByTestId("view-tab-changes"));
		await waitFor(() =>
			expect(
				screen.getByText(/feat: polish interactive component/u),
			).toBeInTheDocument(),
		);
	});
});
