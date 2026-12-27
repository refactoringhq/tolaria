import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_FLOWS, ALL_SCENARIOS } from "../scenarios/registry.ts";
import type {
	BaselineVariantEntry,
	CaptureVariantRecord,
	CatalogManifest,
	CatalogScreenEntry,
	VariantDiffRecord,
} from "../scenarios/schema.ts";
import { App } from "../src/App.tsx";

function buildFixtureManifest(): CatalogManifest {
	const screens: CatalogScreenEntry[] = ALL_SCENARIOS.map((scenario) => {
		const isSampleDesktop = scenario.key === "desktop.workspace.default";
		const isSampleWeb = scenario.key === "invite.email";
		const hasCapture = isSampleDesktop || isSampleWeb;
		const current: Record<string, CaptureVariantRecord> = {};
		if (hasCapture) {
			current["desktop:light"] = {
				viewport: "desktop",
				theme: "light",
				imagePath: `catalog-data/current/${scenario.platform}/${scenario.key}.png`,
				width: 1440,
				height: 900,
				sha256: "abc123",
				capturedAt: "2026-12-27T12:00:00.000Z",
				source: scenario.source,
				commitSha: "04efef986",
			};
		}
		const previous: Record<string, BaselineVariantEntry> = {};
		const diffs: Record<string, VariantDiffRecord> = {};
		if (isSampleWeb) {
			previous["desktop:light"] = {
				screenKey: scenario.key,
				platform: "web",
				viewport: "desktop",
				theme: "light",
				imagePath: "catalog-data/baselines/web/invite.email.png",
				sha256: "old999",
				width: 1440,
				height: 900,
				reviewedAt: "2026-12-26T12:00:00.000Z",
				commitSha: "111222333",
			};
			diffs["desktop:light"] = {
				viewport: "desktop",
				theme: "light",
				status: "changed",
				diffPixels: 420,
				totalPixels: 1296000,
				diffRatio: 0.012,
				diffImagePath: "catalog-data/diffs/web/invite.email.png",
			};
		}
		return {
			scenario,
			availability: hasCapture ? "captured" : "missing",
			current,
			previous,
			proposals: [],
			diffs,
			hasChanges: isSampleWeb,
			maxDiffRatio: isSampleWeb ? 0.012 : 0,
			changeStatus: isSampleWeb
				? "changed"
				: hasCapture
					? "unchanged"
					: "missing",
		};
	});

	return {
		schemaVersion: 1,
		generatedAt: "2026-12-27T12:00:00.000Z",
		build: { tolariaSha: "04efef986", cloudSha: "c10ud1234" },
		summary: {
			all: {
				totalScreens: screens.length,
				capturedScreens: 2,
				partialScreens: 0,
				plannedOrExternalScreens: 0,
				missingScreens: screens.length - 2,
				changedScreens: 1,
				newScreens: 0,
				flowCount: ALL_FLOWS.length,
			},
			desktop: {
				totalScreens: screens.filter((s) => s.scenario.platform === "desktop")
					.length,
				capturedScreens: 1,
				partialScreens: 0,
				plannedOrExternalScreens: 0,
				missingScreens: 26,
				changedScreens: 0,
				newScreens: 0,
				flowCount: 7,
			},
			web: {
				totalScreens: screens.filter((s) => s.scenario.platform === "web")
					.length,
				capturedScreens: 1,
				partialScreens: 0,
				plannedOrExternalScreens: 0,
				missingScreens: 60,
				changedScreens: 1,
				newScreens: 0,
				flowCount: 11,
			},
		},
		flows: [...ALL_FLOWS],
		screens,
	};
}

describe("Tolaria UI Catalog App", () => {
	beforeEach(() => {
		window.history.replaceState(null, "", "/?platform=desktop&view=flows");
		const manifest = buildFixtureManifest();
		vi.stubGlobal(
			"fetch",
			vi.fn(async (input: RequestInfo | URL) => {
				const url = String(input);
				if (url.includes("catalog.json")) {
					return new Response(JSON.stringify(manifest), { status: 200 });
				}
				if (url.includes("/api/catalog/capabilities")) {
					return new Response(JSON.stringify({ writable: false }), {
						status: 200,
					});
				}
				return new Response("not found", { status: 404 });
			}),
		);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		window.localStorage.clear();
	});

	it("separates Desktop and Web tabs, navigates Flows/Screens/Changes, and steps with keyboard", async () => {
		render(<App />);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Four-panel workspace" }),
			).toBeInTheDocument(),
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

		fireEvent.click(screen.getByTestId("view-tab-changes"));
		await waitFor(() =>
			expect(
				screen.getAllByText("Invitation email").length,
			).toBeGreaterThanOrEqual(1),
		);
	});
});
