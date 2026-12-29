import { DESKTOP_COMPONENT_SCENARIOS } from "./desktopScenarios.ts";
import { APP_SHELL_SCENARIOS } from "./realAppStage.tsx";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import { WEB_ACCOUNT_SHARING_SCENARIOS } from "./webAccountSharingScenarios.ts";
import { WEB_LIFECYCLE_SCENARIOS } from "./webLifecycleScenarios.ts";

export const SANDBOX_SCENARIOS: Readonly<Record<string, SandboxStorySpec>> = {
	...DESKTOP_COMPONENT_SCENARIOS,
	...WEB_ACCOUNT_SHARING_SCENARIOS,
	...WEB_LIFECYCLE_SCENARIOS,
	...APP_SHELL_SCENARIOS,
};

export function getSandboxScenario(
	screenKey: string,
): SandboxStorySpec | undefined {
	return SANDBOX_SCENARIOS[screenKey];
}
