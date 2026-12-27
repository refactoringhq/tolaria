import { areAiFeaturesEnabled } from "../lib/aiFeatures";
import type { Settings } from "../types";
import { useSharedNotesReader } from "./useSharedNotesView";

/** AI works on a whole vault, so people who got single notes don't see it, whatever they set. */
export function useAiFeatures(
	settings: Pick<Settings, "ai_features_enabled">,
): boolean {
	const reader = useSharedNotesReader();
	return reader === null && areAiFeaturesEnabled(settings);
}
