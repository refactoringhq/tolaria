import { FEATURE_COMPONENT_STORIES } from "./featureComponentStories.ts";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import { UI_PRIMITIVE_STORIES } from "./uiPrimitiveStories.ts";

export const COMPONENT_STORIES: Readonly<Record<string, SandboxStorySpec>> = {
	...UI_PRIMITIVE_STORIES,
	...FEATURE_COMPONENT_STORIES,
};

export function getComponentStory(id: string): SandboxStorySpec | undefined {
	return COMPONENT_STORIES[id];
}
