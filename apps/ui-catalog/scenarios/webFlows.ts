import type { FlowDefinition, ScenarioDefinition } from "./schema.ts";
import {
	WEB_ACCOUNT_SHARING_FLOWS,
	WEB_ACCOUNT_SHARING_SCENARIOS,
} from "./webAccountSharingFlows.ts";
import {
	WEB_LIFECYCLE_FLOWS,
	WEB_LIFECYCLE_SCENARIOS,
} from "./webLifecycleFlows.ts";
import { WEB_SHARED_IMAGE_SCENARIOS } from "./webSharedImageScenarios.ts";
import { WEB_SHARING_UPKEEP_SCENARIOS } from "./webSharingUpkeepScenarios.ts";
import {
	WEB_SITE_RECOVERY_FLOWS,
	WEB_SITE_RECOVERY_SCENARIOS,
} from "./webSiteRecoveryFlows.ts";
import {
	WEB_WORKSPACE_FLOWS,
	WEB_WORKSPACE_SCENARIOS,
} from "./webWorkspaceFlows.ts";

export const WEB_SCENARIOS: readonly ScenarioDefinition[] = [
	...WEB_ACCOUNT_SHARING_SCENARIOS,
	...WEB_SHARED_IMAGE_SCENARIOS,
	...WEB_SHARING_UPKEEP_SCENARIOS,
	...WEB_LIFECYCLE_SCENARIOS,
	...WEB_WORKSPACE_SCENARIOS,
	...WEB_SITE_RECOVERY_SCENARIOS,
];

/** In the order of their numbers, whichever file they are in. */
export const WEB_FLOWS: readonly FlowDefinition[] = [
	...WEB_ACCOUNT_SHARING_FLOWS,
	...WEB_LIFECYCLE_FLOWS,
	...WEB_WORKSPACE_FLOWS,
	...WEB_SITE_RECOVERY_FLOWS,
].sort((one, other) => one.order - other.order);
