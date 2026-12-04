import { resolveCollectionLayoutKey } from "../shared/collectionPresentation";
import type { SidebarSelection } from "../types";

export function collectionLayoutKey(selection: SidebarSelection): string {
	return resolveCollectionLayoutKey(
		selection.kind === "entity"
			? { kind: "entity", path: selection.entry.path }
			: selection,
	);
}
