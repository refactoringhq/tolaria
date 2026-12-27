import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ALL_FLOWS, ALL_SCENARIOS } from "../scenarios/registry.ts";
import type {
	BaselineVariantEntry,
	CaptureVariantRecord,
	CatalogManifest,
	CatalogScreenEntry,
	ProposalRecord,
	VariantDiffRecord,
} from "../scenarios/schema.ts";
import { App } from "../src/App.tsx";

function buildScreenEntry(
	scenario: (typeof ALL_SCENARIOS)[number],
): CatalogScreenEntry {
	const isDesktop = scenario.key === "desktop.workspace.default";
	const isInviteEmail = scenario.key === "invite.email";
	const hasCapture = isDesktop || isInviteEmail;
	const current: Record<string, CaptureVariantRecord> = {};
	if (hasCapture) {
		current["desktop:light"] = {
			viewport: "desktop",
			theme: "light",
			imagePath: `catalog-data/current/${scenario.platform}/${scenario.key}.png`,
			width: 1440,
			height: 900,
			sha256: "cur123",
			capturedAt: "2026-12-27T12:00:00.000Z",
			source: scenario.source,
			commitSha: "04efef986",
			cloudCommitSha: isInviteEmail ? "c10ud1234" : undefined,
		};
	}
	const previous: Record<string, BaselineVariantEntry> = {};
	const diffs: Record<string, VariantDiffRecord> = {};
	const proposals: ProposalRecord[] = [];
	if (isInviteEmail) {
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
		proposals.push({
			id: "prop-1",
			screenKey: scenario.key,
			platform: "web",
			viewport: "desktop",
			theme: "light",
			title: "Compact invite CTA",
			author: "Luca",
			rationale: "Tighter spacing",
			status: "review",
			createdAt: "2026-12-27T11:00:00.000Z",
			imagePath: "catalog-data/proposals/web/prop-1.png",
		});
	}
	return {
		scenario,
		availability: hasCapture ? "captured" : "missing",
		current,
		previous,
		proposals,
		diffs,
		hasChanges: isInviteEmail,
		maxDiffRatio: isInviteEmail ? 0.012 : 0,
		changeStatus: isInviteEmail
			? "changed"
			: hasCapture
				? "unchanged"
				: "missing",
	};
}

function buildRichManifest(): CatalogManifest {
	const screens = ALL_SCENARIOS.map(buildScreenEntry);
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
				missingScreens: 78,
				changedScreens: 1,
				newScreens: 0,
				flowCount: 11,
			},
		},
		flows: [...ALL_FLOWS],
		screens,
	};
}

function stubFetch(manifest: CatalogManifest, writable: boolean) {
	const calls: Array<{ url: string; method: string }> = [];
	const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = String(input);
		calls.push({ url, method: init?.method ?? "GET" });
		if (url.includes("catalog.json")) {
			return new Response(JSON.stringify(manifest), { status: 200 });
		}
		if (url.includes("/api/catalog/capabilities")) {
			return new Response(JSON.stringify({ writable }), { status: 200 });
		}
		if (url.includes("/api/catalog/approve")) {
			return new Response(JSON.stringify({ approvedVariants: 1, manifest }), {
				status: 200,
			});
		}
		if (url.includes("/api/catalog/propose")) {
			return new Response(JSON.stringify({ manifest }), { status: 200 });
		}
		return new Response("not found", { status: 404 });
	});
	vi.stubGlobal("fetch", fn);
	return calls;
}

describe("Catalog interactive comparison, keyboard, gallery, and review actions", () => {
	beforeEach(() => {
		window.localStorage.clear();
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText: vi.fn().mockResolvedValue(undefined) },
			configurable: true,
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		window.localStorage.clear();
	});

	it("switches compare modes, versions, zoom levels, and metadata strip", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=flows&screen=invite.email",
		);
		stubFetch(buildRichManifest(), false);

		render(<App />);
		await screen.findByText("Copy link");

		fireEvent.click(screen.getByText("Split"));
		const split = screen.getByLabelText("Comparison split position");
		fireEvent.change(split, { target: { value: "70" } });
		expect((split as HTMLInputElement).value).toBe("70");

		fireEvent.click(screen.getByText("Onion"));
		const opacity = screen.getByLabelText("Overlay opacity");
		fireEvent.change(opacity, { target: { value: "35" } });
		expect((opacity as HTMLInputElement).value).toBe("35");

		fireEvent.click(screen.getByText("Side by side"));
		fireEvent.click(screen.getByText("Diff map"));
		fireEvent.click(screen.getByText("Single"));
		fireEvent.click(screen.getByText("100%"));
		fireEvent.click(screen.getByText("135%"));
		fireEvent.click(screen.getByText("Fit"));

		fireEvent.click(screen.getByText(/Proposed \(1\)/u));
		fireEvent.click(screen.getByText("Previous"));
		fireEvent.click(screen.getByText("Current"));

		fireEvent.click(screen.getByLabelText("Toggle screen metadata"));
		expect(screen.getByText(/c10ud123/u)).toBeInTheDocument();

		fireEvent.click(screen.getByText("Copy link"));
		fireEvent.click(screen.getByText("Agent ref"));
		fireEvent.click(screen.getByText("Mark reviewed"));
		await screen.findByText(/Marked reviewed locally/u);
	});

	it("navigates gallery filters, keyboard shortcuts, and step controls", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=flows&screen=invite.email",
		);
		stubFetch(buildRichManifest(), false);

		render(<App />);
		await screen.findByText("Copy link");

		fireEvent.keyDown(window, { key: "?" });
		const dialog = await screen.findByRole("dialog");
		fireEvent.keyDown(dialog, { key: "Escape" });

		fireEvent.keyDown(window, { key: "2" });
		await screen.findByText(/All sources/u);
		const search = screen.getByLabelText("Filter screens");
		fireEvent.change(search, { target: { value: "Invitation email" } });
		fireEvent.click(screen.getByText(/Preview:/u));
		fireEvent.click(screen.getAllByText(/Email/u)[0]);
		fireEvent.click(screen.getByText(/All sources/u));
		fireEvent.click(
			screen.getByLabelText("Toggle catalog light or dark appearance"),
		);

		fireEvent.keyDown(window, { key: "1" });
		fireEvent.click(screen.getByLabelText("Next step"));
		fireEvent.click(screen.getByLabelText("Previous step"));
		fireEvent.keyDown(window, { key: "ArrowLeft" });
		fireEvent.keyDown(window, { key: "t" });
		fireEvent.keyDown(window, { key: "3" });
		fireEvent.keyDown(window, { key: "1" });
	});

	it("approves changes and uploads a proposed design in writable dev mode", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=changes&screen=invite.email",
		);
		const calls = stubFetch(buildRichManifest(), true);

		render(<App />);
		await screen.findByText("Mark reviewed");

		fireEvent.click(screen.getByText("Mark reviewed"));
		await waitFor(() =>
			expect(calls.some((c) => c.url.includes("/api/catalog/approve"))).toBe(
				true,
			),
		);

		fireEvent.click(screen.getByText(/Approve all/u));
		fireEvent.click(screen.getByTestId("view-tab-flows"));
		await screen.findByText("Proposal");
		fireEvent.click(screen.getByText("Proposal"));
		await screen.findByText("Attach Proposed Design");

		fireEvent.change(screen.getByLabelText("Proposal title"), {
			target: { value: "Cleaner invite card" },
		});
		fireEvent.change(screen.getByLabelText("Author / Agent"), {
			target: { value: "Claude" },
		});
		fireEvent.change(screen.getByLabelText("Linear issue (optional)"), {
			target: { value: "TOL-801" },
		});
		fireEvent.change(screen.getByLabelText("Rationale"), {
			target: { value: "Reduce text density" },
		});

		const fileInput = document.querySelector("#proposal-file");
		expect(fileInput).toBeTruthy();
		const fakePng = new File([new Uint8Array([137, 80, 78, 71])], "mock.png", {
			type: "image/png",
		});
		fireEvent.change(fileInput as HTMLInputElement, {
			target: { files: [fakePng] },
		});

		const submitBtn = screen.getByText("Attach & Compare");
		await waitFor(() => expect(submitBtn).not.toBeDisabled());
		fireEvent.click(submitBtn);
		await waitFor(() =>
			expect(calls.some((c) => c.url.includes("/api/catalog/propose"))).toBe(
				true,
			),
		);
	});

	it("renders empty external handoff card and static CLI hint when read-only", async () => {
		window.history.replaceState(
			null,
			"",
			"/?platform=web&view=flows&screen=plan.checkout",
		);
		stubFetch(buildRichManifest(), false);

		render(<App />);
		await screen.findByText(/External third-party handoff/u);
		fireEvent.click(screen.getByText(/Attach proposed design/u));
		await screen.findByText(/static read-only mode/u);
	});
});
