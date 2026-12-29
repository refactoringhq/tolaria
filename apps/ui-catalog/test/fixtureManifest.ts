import { vi } from "vitest";
import { getLiveMountSpec } from "../scenarios/liveMounts.ts";
import { ALL_FLOWS, ALL_SCENARIOS } from "../scenarios/registry.ts";
import type {
	CatalogManifest,
	CatalogScreenEntry,
	InteractiveMountKind,
	PlatformSummary,
	ScenarioDefinition,
} from "../scenarios/schema.ts";

function isCloudSource(source: ScenarioDefinition["source"]): boolean {
	return source === "web-cloud" || source === "web-email";
}

function resolveMountKind(scenario: ScenarioDefinition): InteractiveMountKind {
	if (scenario.source === "external") return "external";
	if (isCloudSource(scenario.source)) return "cloud-html";
	if (scenario.source === "web-site") return "site-page";
	return getLiveMountSpec(scenario.key)?.mountKind ?? "component";
}

function buildRecentChanges(
	scenario: ScenarioDefinition,
	changedKeys: ReadonlySet<string>,
) {
	if (!changedKeys.has(scenario.key)) return [];
	return [
		{
			commitSha: "9d86d92d01234567",
			shortSha: "9d86d92d",
			date: "2026-12-28T20:00:00Z",
			subject: "feat: polish interactive component",
			matchedFiles: [...(scenario.componentHints ?? [])],
		},
	];
}

function buildScreenEntry(
	scenario: ScenarioDefinition,
	changedKeys: ReadonlySet<string>,
): CatalogScreenEntry {
	const isCloud = isCloudSource(scenario.source);
	const recentChanges = buildRecentChanges(scenario, changedKeys);
	const spec = getLiveMountSpec(scenario.key);
	return {
		scenario,
		availability: scenario.source === "external" ? "external" : "live",
		mountKind: resolveMountKind(scenario),
		cloudHtml: isCloud
			? {
					light: `catalog-data/cloud-docs/${scenario.key}__light.html`,
					dark: `catalog-data/cloud-docs/${scenario.key}__dark.html`,
					sha256: "abc123",
					generatedAt: "2026-12-28T12:00:00.000Z",
					cloudCommitSha: "c10ud1234",
				}
			: undefined,
		siteRoute:
			scenario.source === "web-site"
				? "catalog-data/site/index.html"
				: undefined,
		componentStoryIds: [...(spec?.componentStoryIds ?? [])],
		recentChanges,
		lastChangedAt: recentChanges[0]?.date,
	};
}

function summarizeEntries(
	entries: readonly CatalogScreenEntry[],
	flowCount: number,
): PlatformSummary {
	return {
		totalScreens: entries.length,
		liveScreens: entries.filter((item) => item.availability === "live").length,
		externalScreens: entries.filter((item) => item.availability === "external")
			.length,
		missingScreens: 0,
		recentlyChangedScreens: entries.filter(
			(item) => item.recentChanges.length > 0,
		).length,
		flowCount,
	};
}

export function buildFixtureManifest(
	changedKeys: readonly string[] = [],
): CatalogManifest {
	const changedSet = new Set(changedKeys);
	const screens = ALL_SCENARIOS.map((scenario) =>
		buildScreenEntry(scenario, changedSet),
	);
	const desktop = screens.filter(
		(entry) => entry.scenario.platform === "desktop",
	);
	const web = screens.filter((entry) => entry.scenario.platform === "web");

	return {
		schemaVersion: 2,
		generatedAt: "2026-12-28T20:00:00.000Z",
		build: { tolariaSha: "9d86d92d0", cloudSha: "c10ud1234" },
		summary: {
			all: summarizeEntries(screens, ALL_FLOWS.length),
			desktop: summarizeEntries(desktop, 7),
			web: summarizeEntries(web, 11),
		},
		flows: [...ALL_FLOWS],
		screens,
	};
}

export function stubCatalogFetch(manifest: CatalogManifest): void {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL) => {
			if (String(input).includes("catalog.json")) {
				return new Response(JSON.stringify(manifest), { status: 200 });
			}
			return new Response("not found", { status: 404 });
		}),
	);
}
