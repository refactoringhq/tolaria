import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";
import { buildFixtureManifest, stubCatalogFetch } from "./fixtureManifest.ts";

function dispatchSandboxMessage(
	iframe: HTMLIFrameElement,
	data: Record<string, unknown>,
): void {
	window.dispatchEvent(
		new MessageEvent("message", {
			origin: window.location.origin,
			source: iframe.contentWindow,
			data,
		}),
	);
}

describe("Catalog live stage, Inspect drawer, Components workbench, and Cloud HTML framing", () => {
	beforeEach(() => {
		window.localStorage.clear();
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: vi.fn().mockResolvedValue(undefined) },
			configurable: true,
		});
		stubCatalogFetch(buildFixtureManifest());
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		window.localStorage.clear();
	});

	it("toggles Inspect drawer, receives postMessage controls/events, and jumps to Components workbench", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=flows&screen=account.menu",
		);
		render(<App />);
		await screen.findByText("Copy link");

		fireEvent.click(screen.getByTestId("toggle-inspect-btn"));
		expect(screen.getByTestId("inspect-drawer")).toBeInTheDocument();
		const iframe = screen.getByTestId("live-stage-iframe") as HTMLIFrameElement;

		act(() => {
			dispatchSandboxMessage(iframe, {
				type: "sandbox:ready",
				targetId: "account.menu",
				controls: [
					{
						id: "loggedOut",
						label: "Logged out",
						type: "boolean",
						defaultValue: false,
					},
				],
				values: { loggedOut: false },
			});
			dispatchSandboxMessage(iframe, {
				type: "sandbox:event",
				event: {
					id: "evt-1",
					time: "12:00:00",
					name: "navigate",
					detail: "/billing",
				},
			});
		});

		await screen.findByText("Logged out");
		expect(screen.getByText("/billing")).toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "AccountMenu" }));
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "AccountMenu" }),
			).toBeInTheDocument(),
		);
	});

	it("mounts Cloud emails in a zero-script sandboxed iframe and shows External card for Stripe", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=flows&screen=invite.email&theme=dark",
		);
		render(<App />);
		const iframe = (await screen.findByTestId(
			"live-stage-iframe",
		)) as HTMLIFrameElement;
		expect(iframe.getAttribute("sandbox")).toBe("");
		expect(iframe.getAttribute("src")).toContain("invite.email__dark.html");
		expect(screen.getByText("noreply@mail.tolaria.md")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Copy link"));
		fireEvent.click(screen.getByText("Agent ref"));
		fireEvent.keyDown(window, { key: "?" });
		const dialog = await screen.findByRole("dialog");
		fireEvent.keyDown(dialog, { key: "Escape" });

		act(() => {
			window.history.replaceState(
				null,
				"",
				"/?platform=web&view=flows&screen=plan.checkout",
			);
			window.dispatchEvent(new PopStateEvent("popstate"));
		});
		await screen.findByText(/External third-party handoff/u);
	});
});
