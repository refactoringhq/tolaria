import { useCallback, useMemo, useState } from "react";
import type { FilterCondition, FilterNode, VaultEntry, ViewFile } from "../types";
import { filterEntriesForViewFile } from "../utils/noteListHelpers";
import { trackEvent } from "../lib/telemetry";

function isFilterCondition(node: FilterNode): node is FilterCondition {
	return "field" in node;
}

function isTypeEqualityFilter(node: FilterCondition): boolean {
	return (node.field.toLowerCase() === "type" || node.field.toLowerCase() === "isa") &&
		node.op === "equals" && typeof node.value === "string" && node.value.trim().length > 0;
}

function creationTypeForView(view: ViewFile | null): string | null {
	if (!view || !("all" in view.definition.filters)) return null;
	const condition = view.definition.filters.all.filter(isFilterCondition).find(isTypeEqualityFilter);
	return condition && typeof condition.value === "string"
		? condition.value
		: null;
}

function creationPropertiesForView(view: ViewFile | null): Record<string, string> {
	if (!view || !("all" in view.definition.filters)) return {};
	return Object.fromEntries(view.definition.filters.all
		.filter(isFilterCondition)
		.filter((condition) => {
			const field = condition.field.toLowerCase();
			return field !== "type" && field !== "isa" && ["equals", "contains", "any_of"].includes(condition.op) && typeof condition.value === "string";
		})
		.map((condition) => {
			const field = condition.field.toLowerCase();
			const rawValue = condition.value as string;
			const value = field === "belongs_to" && !rawValue.startsWith("[[")
				? `[[${rawValue}]]`
				: rawValue;
			return [condition.field, value];
		}));
}

const STORAGE_KEY_PREFIX = "tolaria:pinned-saved-view:";

function storageKey(vaultPath: string): string {
	return `${STORAGE_KEY_PREFIX}${vaultPath}`;
}

function withStorageFallback<T>(operation: () => T, fallback: T): T {
	try {
		return operation();
	} catch {
		return fallback;
	}
}

function loadPinnedFilename(vaultPath: string): string | null {
	if (!vaultPath) return null;
	return withStorageFallback(() => localStorage.getItem(storageKey(vaultPath)), null);
}

export function usePinnedSavedView(
	vaultPath: string,
	views: ViewFile[],
	entries: VaultEntry[],
) {
	const [pinOverride, setPinOverride] = useState<{ vaultPath: string; filename: string | null } | null>(null);
	const pinnedFilename = pinOverride?.vaultPath === vaultPath
		? pinOverride.filename
		: loadPinnedFilename(vaultPath);

	const pinnedView = useMemo(
		() => views.find((view) => view.filename === pinnedFilename) ?? null,
		[pinnedFilename, views],
	);

	const pinView = useCallback(
		(filename: string) => {
			withStorageFallback(
				() => localStorage.setItem(storageKey(vaultPath), filename),
				undefined,
			);
			setPinOverride({ vaultPath, filename });
			trackEvent("saved_view_pinned");
		},
		[vaultPath],
	);

	const unpinView = useCallback(() => {
		withStorageFallback(() => localStorage.removeItem(storageKey(vaultPath)), undefined);
		setPinOverride({ vaultPath, filename: null });
		trackEvent("saved_view_unpinned");
	}, [vaultPath]);

	const scopedEntries = useMemo(
		() =>
			pinnedView ? filterEntriesForViewFile(entries, pinnedView) : entries,
		[entries, pinnedView],
	);
	const creationType = useMemo(() => creationTypeForView(pinnedView), [pinnedView]);
	const creationProperties = useMemo(() => creationPropertiesForView(pinnedView), [pinnedView]);

	return {
		pinnedView,
		pinnedFilename: pinnedView?.filename ?? null,
		creationType,
		creationProperties,
		pinView,
		unpinView,
		scopedEntries,
	};
}
