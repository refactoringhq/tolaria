import { DESKTOP_FLOWS, DESKTOP_SCENARIOS } from "./desktopFlows.ts";
import { LIVE_SCENARIO_MOUNTS, SITE_SCENARIO_ROUTES } from "./liveMounts.ts";
import {
	type CatalogPlatform,
	type FlowDefinition,
	isValidScenarioKey,
	type ScenarioDefinition,
} from "./schema.ts";
import { WEB_FLOWS, WEB_SCENARIOS } from "./webFlows.ts";

export const ALL_FLOWS: readonly FlowDefinition[] = [
	...DESKTOP_FLOWS,
	...WEB_FLOWS,
];

export const ALL_SCENARIOS: readonly ScenarioDefinition[] = [
	...DESKTOP_SCENARIOS,
	...WEB_SCENARIOS,
];

const SCENARIOS_BY_KEY = new Map<string, ScenarioDefinition>(
	ALL_SCENARIOS.map((scenario) => [scenario.key, scenario]),
);

const FLOWS_BY_ID = new Map<string, FlowDefinition>(
	ALL_FLOWS.map((flow) => [flow.id, flow]),
);

export function getFlowsByPlatform(
	platform: CatalogPlatform | "all",
): readonly FlowDefinition[] {
	if (platform === "all") return ALL_FLOWS;
	return ALL_FLOWS.filter((flow) => flow.platform === platform);
}

export function getScenariosByPlatform(
	platform: CatalogPlatform | "all",
): readonly ScenarioDefinition[] {
	if (platform === "all") return ALL_SCENARIOS;
	return ALL_SCENARIOS.filter((scenario) => scenario.platform === platform);
}

export function getScenarioByKey(key: string): ScenarioDefinition | undefined {
	return SCENARIOS_BY_KEY.get(key);
}

export function getFlowById(flowId: string): FlowDefinition | undefined {
	return FLOWS_BY_ID.get(flowId);
}

function validateScenarioKeys(
	scenarios: readonly ScenarioDefinition[],
	errors: string[],
): Map<string, ScenarioDefinition> {
	const seen = new Map<string, ScenarioDefinition>();
	for (const scenario of scenarios) {
		if (!isValidScenarioKey(scenario.key)) {
			errors.push(`Invalid scenario key format: "${scenario.key}"`);
		}
		if (seen.has(scenario.key)) {
			errors.push(`Duplicate scenario key: "${scenario.key}"`);
		}
		if (scenario.viewports.length === 0 || scenario.themes.length === 0) {
			errors.push(
				`Scenario "${scenario.key}" must define viewports and themes`,
			);
		}
		seen.set(scenario.key, scenario);
	}
	return seen;
}

function validateFlowLinks(
	flows: readonly FlowDefinition[],
	scenarioMap: Map<string, ScenarioDefinition>,
	errors: string[],
): Set<string> {
	const seenFlowIds = new Set<string>();
	const referencedKeys = new Set<string>();
	for (const flow of flows) {
		if (seenFlowIds.has(flow.id)) {
			errors.push(`Duplicate flow id: "${flow.id}"`);
		}
		seenFlowIds.add(flow.id);
		for (const key of flow.screenKeys) {
			const scenario = scenarioMap.get(key);
			if (!scenario) {
				errors.push(`Flow "${flow.id}" references unknown screen "${key}"`);
				continue;
			}
			if (scenario.platform !== flow.platform) {
				errors.push(
					`Platform mismatch: flow "${flow.id}" (${flow.platform}) references "${key}" (${scenario.platform})`,
				);
			}
			referencedKeys.add(key);
		}
	}
	return referencedKeys;
}

function validateLiveMountCoverage(
	scenarios: readonly ScenarioDefinition[],
	errors: string[],
): void {
	const scenarioKeys = new Set(scenarios.map((scenario) => scenario.key));
	for (const scenario of scenarios) {
		if (
			(scenario.source === "desktop-app" || scenario.source === "web-app") &&
			!LIVE_SCENARIO_MOUNTS[scenario.key]
		) {
			errors.push(
				`Interactive mount missing for "${scenario.key}" (${scenario.source})`,
			);
		}
		if (scenario.source === "web-site" && !SITE_SCENARIO_ROUTES[scenario.key]) {
			errors.push(`Site route missing for "${scenario.key}" (web-site)`);
		}
	}
	for (const mountKey of Object.keys(LIVE_SCENARIO_MOUNTS)) {
		if (!scenarioKeys.has(mountKey)) {
			errors.push(`Stale live mount references unknown scenario "${mountKey}"`);
		}
	}
}

export function validateRegistry(
	flows: readonly FlowDefinition[] = ALL_FLOWS,
	scenarios: readonly ScenarioDefinition[] = ALL_SCENARIOS,
	checkMounts = scenarios === ALL_SCENARIOS,
): string[] {
	const errors: string[] = [];
	const scenarioMap = validateScenarioKeys(scenarios, errors);
	const referenced = validateFlowLinks(flows, scenarioMap, errors);

	for (const scenario of scenarios) {
		if (!referenced.has(scenario.key)) {
			errors.push(`Orphan scenario not listed in any flow: "${scenario.key}"`);
		}
	}
	if (checkMounts) {
		validateLiveMountCoverage(scenarios, errors);
	}
	return errors;
}
