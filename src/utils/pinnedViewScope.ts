import type { InboxPeriod, SidebarSelection, VaultEntry } from "../types";
import { filterInboxEntries } from "./noteListHelpers";

export function inboxCountForScope(
	fallbackCount: number,
	entries: VaultEntry[],
	period: InboxPeriod,
	shouldScope: boolean,
): number {
	return shouldScope ? filterInboxEntries(entries, period).length : fallbackCount;
}

export function noteListEntriesForScope(
	selection: SidebarSelection,
	allEntries: VaultEntry[],
	scopedEntries: VaultEntry[],
	shouldScope: boolean,
): VaultEntry[] {
	if (selection.kind === "entity" || !shouldScope) return allEntries;
	return scopedEntries;
}

export function pulsePathsForScope(entries: VaultEntry[], shouldScope: boolean): string[] | undefined {
	return shouldScope ? entries.map((entry) => entry.path) : undefined;
}
