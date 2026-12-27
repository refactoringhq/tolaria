import type {
	CatalogPlatform,
	CatalogScreenEntry,
	DiffStatus,
	FlowDefinition,
	PlatformSummary,
	ScenarioDefinition,
	ScreenAvailability,
	VariantDiffRecord,
} from "../scenarios/schema.ts";

export function computeAvailability(
	scenario: ScenarioDefinition,
	capturedCount: number,
): ScreenAvailability {
	if (scenario.source === "external") return "external";
	if (scenario.source === "planned") return "planned";
	const expected = scenario.viewports.length * scenario.themes.length;
	if (capturedCount === 0) return "missing";
	return capturedCount >= expected ? "captured" : "partial";
}

function pickPrimaryDiffStatus(statuses: Set<DiffStatus>): DiffStatus {
	if (statuses.has("changed")) return "changed";
	if (statuses.has("new")) return "new";
	if (statuses.has("removed")) return "removed";
	return "unchanged";
}

export function computeScreenChangeStatus(
	diffs: Record<string, VariantDiffRecord>,
): { status: DiffStatus; maxDiffRatio: number; hasChanges: boolean } {
	const records = Object.values(diffs);
	if (records.length === 0) {
		return { status: "missing", maxDiffRatio: 0, hasChanges: false };
	}
	const statuses = new Set(records.map((record) => record.status));
	const maxDiffRatio = records.reduce(
		(highest, record) => Math.max(highest, record.diffRatio),
		0,
	);
	const status = pickPrimaryDiffStatus(statuses);
	return {
		status,
		maxDiffRatio: status === "unchanged" ? 0 : maxDiffRatio,
		hasChanges: status !== "unchanged",
	};
}

function accumulateScreenCounts(
	summary: PlatformSummary,
	entry: CatalogScreenEntry,
): void {
	if (entry.availability === "captured") summary.capturedScreens += 1;
	else if (entry.availability === "partial") summary.partialScreens += 1;
	else if (
		entry.availability === "planned" ||
		entry.availability === "external"
	) {
		summary.plannedOrExternalScreens += 1;
	} else {
		summary.missingScreens += 1;
	}

	if (entry.changeStatus === "changed") summary.changedScreens += 1;
	else if (entry.changeStatus === "new") summary.newScreens += 1;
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
		capturedScreens: 0,
		partialScreens: 0,
		plannedOrExternalScreens: 0,
		missingScreens: 0,
		changedScreens: 0,
		newScreens: 0,
		flowCount: scopedFlows.length,
	};

	for (const entry of scopedScreens) {
		accumulateScreenCounts(summary, entry);
	}
	return summary;
}
