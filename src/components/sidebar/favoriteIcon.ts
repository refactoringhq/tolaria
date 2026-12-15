import type { VaultEntry } from "../../types";
import { getTypeColor } from "../../utils/typeColors";

const FAVORITE_TYPE_ICON_MAP: Record<string, string> = {
	Project: "wrench",
	project: "wrench",
	Experiment: "flask",
	experiment: "flask",
	Responsibility: "target",
	responsibility: "target",
	Procedure: "arrows-clockwise",
	procedure: "arrows-clockwise",
	Person: "users",
	person: "users",
	Event: "calendar-blank",
	event: "calendar-blank",
	Topic: "tag",
	topic: "tag",
	Type: "stack-simple",
	type: "stack-simple",
};

/** The icon and color a favorite shows in the sidebar: its own icon, else its type's. */
export function favoriteIconStyle(
	entry: VaultEntry,
	typeEntryMap: Record<string, VaultEntry>,
) {
	const typeEntry = entry.isA ? typeEntryMap[entry.isA] : undefined;
	return {
		icon:
			entry.icon ??
			typeEntry?.icon ??
			FAVORITE_TYPE_ICON_MAP[entry.isA ?? ""] ??
			"file-text",
		color: getTypeColor(entry.isA ?? null, typeEntry?.color),
	};
}
