import type { FlowDefinition, ScenarioDefinition } from "./schema.ts";
import {
	WEB_ACCOUNT_SHARING_FLOWS,
	WEB_ACCOUNT_SHARING_SCENARIOS,
} from "./webAccountSharingFlows.ts";
import {
	WEB_LIFECYCLE_FLOWS,
	WEB_LIFECYCLE_SCENARIOS,
} from "./webLifecycleFlows.ts";
import {
	WEB_WORKSPACE_RECOVERY_FLOWS,
	WEB_WORKSPACE_RECOVERY_SCENARIOS,
} from "./webWorkspaceFlows.ts";

export const WEB_SCENARIOS: readonly ScenarioDefinition[] = [
	...WEB_ACCOUNT_SHARING_SCENARIOS,
	...WEB_LIFECYCLE_SCENARIOS,
	...WEB_WORKSPACE_RECOVERY_SCENARIOS,
];

export const WEB_FLOWS: readonly FlowDefinition[] = [
	...WEB_ACCOUNT_SHARING_FLOWS,
	...WEB_LIFECYCLE_FLOWS,
	...WEB_WORKSPACE_RECOVERY_FLOWS,
];
