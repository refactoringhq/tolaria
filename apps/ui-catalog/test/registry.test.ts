import { describe, expect, it } from "vitest";
import { LIVE_SCENARIO_MOUNTS } from "../scenarios/liveMounts.ts";
import {
	ALL_FLOWS,
	ALL_SCENARIOS,
	getFlowById,
	getFlowsByPlatform,
	getScenarioByKey,
	getScenariosByPlatform,
	validateRegistry,
} from "../scenarios/registry.ts";
import {
	type CatalogPlatform,
	isValidScenarioKey,
} from "../scenarios/schema.ts";
import { COMPONENT_CATALOG } from "../src/sandbox/componentCatalog.ts";
import { getComponentStory } from "../src/sandbox/componentStoryRegistry.ts";
import { getSandboxScenario } from "../src/sandbox/scenarioRegistry.ts";

function expectFlowsMatchPlatform(platform: CatalogPlatform): void {
	const flows = getFlowsByPlatform(platform);
	for (const flow of flows) {
		expect(flow.platform).toBe(platform);
		expect(
			flow.screenKeys.every(
				(key) => getScenarioByKey(key)?.platform === platform,
			),
		).toBe(true);
	}
}

describe("UI Catalog scenario registry and live mount completeness", () => {
	it("passes strict registry + live mount validation with zero errors", () => {
		expect(validateRegistry()).toEqual([]);
	});

	it("maps every desktop-app and web-app scenario to a real sandbox story", () => {
		for (const key of Object.keys(LIVE_SCENARIO_MOUNTS)) {
			expect(
				getSandboxScenario(key),
				`Missing runtime sandbox harness for ${key}`,
			).toBeDefined();
		}
		for (const meta of COMPONENT_CATALOG) {
			expect(
				getComponentStory(meta.id),
				`Missing runtime component story for ${meta.id}`,
			).toBeDefined();
		}
	});

	it("cleanly separates Desktop and Web flows and screens", () => {
		const desktopFlows = getFlowsByPlatform("desktop");
		const webFlows = getFlowsByPlatform("web");
		const desktopScreens = getScenariosByPlatform("desktop");
		const webScreens = getScenariosByPlatform("web");

		expect(desktopFlows.length).toBeGreaterThanOrEqual(7);
		expect(webFlows.length).toBeGreaterThanOrEqual(11);
		expect(desktopScreens.length).toBeGreaterThanOrEqual(28);
		expect(webScreens.length).toBeGreaterThanOrEqual(80);
		expect(desktopFlows.length + webFlows.length).toBe(ALL_FLOWS.length);
		expect(desktopScreens.length + webScreens.length).toBe(
			ALL_SCENARIOS.length,
		);
		expectFlowsMatchPlatform("desktop");
		expectFlowsMatchPlatform("web");
	});

	it("looks up flows and scenarios by permanent id and validates key grammar", () => {
		expect(getScenarioByKey("invite.email")?.source).toBe("web-email");
		expect(getScenarioByKey("desktop.workspace.default")?.source).toBe(
			"desktop-app",
		);
		expect(getFlowById("web-invitations")?.platform).toBe("web");
		expect(isValidScenarioKey("invite.wrong-account")).toBe(true);
		expect(isValidScenarioKey("Invalid Key!")).toBe(false);
	});

	it("detects platform mismatches, duplicates, and orphan screens", () => {
		const desktopOne = getScenarioByKey("desktop.workspace.default");
		const webOne = getScenarioByKey("vault.menu");
		expect(desktopOne).toBeDefined();
		expect(webOne).toBeDefined();
		if (!desktopOne || !webOne) return;

		const errors = validateRegistry(
			[
				{
					id: "mixed-flow",
					order: 1,
					platform: "desktop",
					title: "Mixed",
					description: "Mixed",
					category: "Test",
					screenKeys: [desktopOne.key, webOne.key, "missing.key"],
				},
			],
			[desktopOne, desktopOne, webOne],
			false,
		);
		expect(errors.some((e) => e.includes("Duplicate scenario key"))).toBe(true);
		expect(errors.some((e) => e.includes("unknown screen"))).toBe(true);
		expect(errors.some((e) => e.includes("Platform mismatch"))).toBe(true);
	});
});
