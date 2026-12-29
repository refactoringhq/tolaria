import type { ScenarioDefinition } from "./schema.ts";

const WEB_THEMES = ["light", "dark"] as const;
const DESKTOP_AND_PHONE = ["desktop", "phone"] as const;

/** Looking after what is shared already. They belong to the flow in webAccountSharingFlows.ts. */
export const WEB_SHARING_UPKEEP_SCENARIOS: readonly ScenarioDefinition[] = [
	{
		key: "sharing.public-links",
		step: "2.12",
		title: "Public links of the vault",
		platform: "web",
		flowId: "web-sharing",
		source: "web-app",
		role: "Vault owner",
		summary:
			"The vault's Share dialog lists every note that anyone with its link can open: what they can do there, copying the link, opening it, and turning it off.",
		viewports: DESKTOP_AND_PHONE,
		themes: WEB_THEMES,
		componentHints: ["src/components/sharing/PublicLinksList.tsx"],
	},
];
