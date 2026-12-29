import { getLiveMountSpec } from "../scenarios/liveMounts.ts";
import { ALL_FLOWS, ALL_SCENARIOS } from "../scenarios/registry.ts";
import type {
	CatalogManifest,
	CatalogScreenEntry,
	InteractiveMountKind,
	LiveCloudHtmlPaths,
	ScenarioDefinition,
	ScreenAvailability,
} from "../scenarios/schema.ts";
import { ingestCloudDocs } from "./cloudDocsIngest.ts";
import {
	type GitCommitSummary,
	matchRecentChangesForScenario,
	readRecentGitCommits,
} from "./gitHistory.ts";
import { writeJsonFile } from "./pathSafety.ts";
import { syncBuiltSitePages } from "./siteSync.ts";
import { summarizePlatform } from "./summaryBuilder.ts";

export interface BuildManifestOptions {
	repoRoot: string;
	catalogRoot: string;
	tolariaSha?: string;
	branch?: string;
	buildLabel?: string;
	commits?: readonly GitCommitSummary[];
}

interface ScreenResolution {
	mountKind: InteractiveMountKind;
	availability: ScreenAvailability;
	cloudHtml?: LiveCloudHtmlPaths;
	siteRoute?: string;
	componentStoryIds: string[];
}

function resolveCloudMount(
	scenarioKey: string,
	cloudByScreen: Map<string, LiveCloudHtmlPaths>,
): ScreenResolution {
	const cloudHtml = cloudByScreen.get(scenarioKey);
	return {
		mountKind: "cloud-html",
		availability: cloudHtml ? "live" : "missing",
		cloudHtml,
		componentStoryIds: [],
	};
}

function resolveSiteMount(
	scenarioKey: string,
	siteByScreen: Map<string, string>,
): ScreenResolution {
	const siteRoute = siteByScreen.get(scenarioKey);
	return {
		mountKind: "site-page",
		availability: siteRoute ? "live" : "missing",
		siteRoute,
		componentStoryIds: [],
	};
}

function resolveAppMount(scenarioKey: string): ScreenResolution {
	const spec = getLiveMountSpec(scenarioKey);
	return {
		mountKind: spec?.mountKind ?? "component",
		availability: spec ? "live" : "missing",
		componentStoryIds: [...(spec?.componentStoryIds ?? [])],
	};
}

function resolveScreenMount(
	scenario: ScenarioDefinition,
	cloudByScreen: Map<string, LiveCloudHtmlPaths>,
	siteByScreen: Map<string, string>,
): ScreenResolution {
	if (scenario.source === "external" || scenario.source === "planned") {
		return {
			mountKind: "external",
			availability: scenario.source,
			componentStoryIds: [],
		};
	}
	if (scenario.source === "web-cloud" || scenario.source === "web-email") {
		return resolveCloudMount(scenario.key, cloudByScreen);
	}
	if (scenario.source === "web-site") {
		return resolveSiteMount(scenario.key, siteByScreen);
	}
	return resolveAppMount(scenario.key);
}

export async function buildCatalogManifest(
	options: BuildManifestOptions,
): Promise<CatalogManifest> {
	const { repoRoot, catalogRoot } = options;
	const commits = options.commits ?? readRecentGitCommits(repoRoot);
	const [cloud, siteRoutes] = await Promise.all([
		ingestCloudDocs(catalogRoot),
		syncBuiltSitePages(repoRoot, catalogRoot),
	]);

	const screens: CatalogScreenEntry[] = ALL_SCENARIOS.map((scenario) => {
		const resolved = resolveScreenMount(scenario, cloud.byScreen, siteRoutes);
		const recentChanges = matchRecentChangesForScenario(scenario, commits);
		return {
			scenario,
			availability: resolved.availability,
			mountKind: resolved.mountKind,
			cloudHtml: resolved.cloudHtml,
			siteRoute: resolved.siteRoute,
			componentStoryIds: resolved.componentStoryIds,
			recentChanges,
			lastChangedAt: recentChanges[0]?.date,
		};
	});

	const manifest: CatalogManifest = {
		schemaVersion: 2,
		generatedAt: new Date().toISOString(),
		build: {
			tolariaSha: options.tolariaSha ?? "local",
			cloudSha: cloud.cloudSha,
			webLockSha: cloud.webLockSha,
			branch: options.branch,
			buildLabel: options.buildLabel,
		},
		summary: {
			all: summarizePlatform(screens, ALL_FLOWS),
			desktop: summarizePlatform(screens, ALL_FLOWS, "desktop"),
			web: summarizePlatform(screens, ALL_FLOWS, "web"),
		},
		flows: [...ALL_FLOWS],
		screens,
	};

	await writeJsonFile(
		catalogRoot,
		"public/catalog-data/catalog.json",
		manifest,
	);
	return manifest;
}
