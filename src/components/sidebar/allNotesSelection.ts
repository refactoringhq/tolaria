import type { SidebarSelection } from "../../types";

/** All Notes hides while an item is pinned, so pinning from it selects the pinned item. */
export function isAllNotesSelection(selection: SidebarSelection): boolean {
	return selection.kind === "filter" && selection.filter === "all";
}
