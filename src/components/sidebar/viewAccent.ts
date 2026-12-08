import { ACCENT_COLORS } from "../../utils/typeColors";

export interface ViewAccent {
	color: string;
}

/** Resolves a saved view's color key to its accent, or null when unset or unknown. */
export function resolveViewAccent(color: string | null): ViewAccent | null {
	const colorKey = color?.trim().toLowerCase();
	if (!colorKey) return null;
	const accent = ACCENT_COLORS.find((candidate) => candidate.key === colorKey);
	if (!accent) return null;
	return {
		color: accent.css,
	};
}
