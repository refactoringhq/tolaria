import type { ScenarioDefinition } from "./schema.ts";

const WEB_THEMES = ["light", "dark"] as const;
const DESKTOP_AND_PHONE = ["desktop", "phone"] as const;

/** Images in a shared note (TOL-659). They belong to the flow in webAccountSharingFlows.ts. */
export const WEB_SHARED_IMAGE_SCENARIOS: readonly ScenarioDefinition[] = [
	{
		key: "sharing.missing-image",
		step: "2.10",
		title: "An image that can’t be shown",
		platform: "web",
		flowId: "web-sharing",
		source: "web-app",
		role: "Guest with the note open",
		summary:
			"In the image's place: its description, and that it can't be shown. The images the owner put into the note show as they always do.",
		viewports: DESKTOP_AND_PHONE,
		themes: WEB_THEMES,
		componentHints: [
			"src/components/MissingImage.tsx",
			"src/components/tolariaImageBlockSpec.ts",
		],
	},
	{
		key: "sharing.image-refused",
		step: "2.11",
		title: "A guest pastes an image",
		platform: "web",
		flowId: "web-sharing",
		source: "web-app",
		role: "Guest who may edit the note",
		summary:
			"Message after pasting, dropping or choosing a file: only people who can edit the whole vault can add images and other files. Nothing is uploaded, and the note stays as it was.",
		viewports: DESKTOP_AND_PHONE,
		themes: WEB_THEMES,
		componentHints: [
			"src/lib/sharing/addedFiles.ts",
			"src/hooks/useImageDrop.ts",
		],
	},
];
