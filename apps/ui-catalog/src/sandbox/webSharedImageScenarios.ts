import { createElement } from "react";
import { translate } from "@/lib/i18n";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import { ToastStageHarness } from "./webLifecycleHarnesses.tsx";
import { MissingImageHarness } from "./webSharedImageHarnesses.tsx";

/** Images in a shared note, as someone sees them who was given only the note (TOL-659). */
export const WEB_SHARED_IMAGE_STORIES: Readonly<
	Record<string, SandboxStorySpec>
> = {
	"sharing.missing-image": {
		id: "sharing.missing-image",
		controls: [
			{
				id: "isDescribed",
				label: "The image has a description",
				type: "boolean",
				defaultValue: true,
			},
		],
		render: (controls) => createElement(MissingImageHarness, { controls }),
	},
	"sharing.image-refused": {
		id: "sharing.image-refused",
		controls: [],
		render: () =>
			createElement(ToastStageHarness, {
				message: translate("en", "editor.imageImport.filesRefused"),
			}),
	},
};
