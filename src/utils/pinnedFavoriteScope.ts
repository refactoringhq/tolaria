import type { VaultEntry } from "../types";
import { resolveEntry, wikilinkTarget } from "./wikilink";

function relationshipRefs(favorite: VaultEntry): string[] {
	return Object.entries(favorite.relationships)
		.filter(([key]) => key.toLowerCase() !== "type")
		.flatMap(([, refs]) => refs);
}

/**
 * A pinned favorite scopes the sidebar to the favorite note and the notes it
 * links to through its relationships (not its type, body links or backlinks).
 */
export function entriesForPinnedFavorite(
	favorite: VaultEntry,
	entries: VaultEntry[],
): VaultEntry[] {
	const scopedPaths = new Set([favorite.path]);
	for (const ref of relationshipRefs(favorite)) {
		const linked = resolveEntry(entries, wikilinkTarget(ref), favorite);
		if (linked) scopedPaths.add(linked.path);
	}
	return entries.filter((entry) => scopedPaths.has(entry.path));
}
