import type {
	CatalogPlatform,
	CatalogScreenEntry,
	FlowDefinition,
	PlatformSummary,
} from "../scenarios/schema.ts";

function accumulateScreenCounts(
	summary: PlatformSummary,
	entry: CatalogScreenEntry,
): void {
	if (entry.availability === "live") summary.liveScreens += 1;
	else if (
		entry.availability === "external" ||
		entry.availability === "planned"
	) {
		summary.externalScreens += 1;
	} else {
		summary.missingScreens += 1;
	}

	if (entry.recentChanges.length > 0) {
		summary.recentlyChangedScreens += 1;
	}
}

export function summarizePlatform(
	screens: readonly CatalogScreenEntry[],
	flows: readonly FlowDefinition[],
	platform?: CatalogPlatform,
): PlatformSummary {
	const scopedScreens = platform
		? screens.filter((entry) => entry.scenario.platform === platform)
		: screens;
	const scopedFlows = platform
		? flows.filter((flow) => flow.platform === platform)
		: flows;

	const summary: PlatformSummary = {
		totalScreens: scopedScreens.length,
		liveScreens: 0,
		externalScreens: 0,
		missingScreens: 0,
		recentlyChangedScreens: 0,
		flowCount: scopedFlows.length,
	};

	for (const entry of scopedScreens) {
		accumulateScreenCounts(summary, entry);
	}
	return summary;
}
