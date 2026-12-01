import { useCallback, useMemo, useState } from "react";
import { trackEvent } from "../lib/telemetry";
import type { FilterCondition, FilterNode, VaultEntry, ViewFile } from "../types";
import { filterEntriesForViewFile } from "../utils/noteListHelpers";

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

interface PinnedViewIdentity {
	filename: string;
	rootPath: string | null;
	legacy?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function structuredPinnedIdentity(parsed: Record<string, unknown>): PinnedViewIdentity | null {
	if (typeof parsed.filename !== "string") return null;
	if (typeof parsed.rootPath !== "string") return null;
	return { filename: parsed.filename, rootPath: parsed.rootPath };
}

function parsePinnedViewIdentity(stored: string): PinnedViewIdentity | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stored);
	} catch {
		// Pre-identity versions stored the filename as plain text.
		return { filename: stored, rootPath: null, legacy: true };
	}
	if (typeof parsed === "string") return { filename: parsed, rootPath: null, legacy: true };
	return isRecord(parsed) ? structuredPinnedIdentity(parsed) : null;
}

function loadPinnedViewIdentity(vaultPath: string): PinnedViewIdentity | null {
	if (!vaultPath) return null;
	const stored = withStorageFallback(() => localStorage.getItem(storageKey(vaultPath)), null);
	return stored ? parsePinnedViewIdentity(stored) : null;
}

function findPinnedView(
	views: ViewFile[],
	identity: PinnedViewIdentity | null,
	vaultPath: string,
): ViewFile | null {
	if (!identity) return null;
	const matchingViews = views.filter((view) => view.filename === identity.filename);
	if (identity.legacy) return matchingViews.length === 1 ? matchingViews[0] : null;
	return matchingViews.find((view) =>
		(view.rootPath ?? view.workspace?.path ?? vaultPath) === identity.rootPath,
	) ?? null;
}

export function usePinnedSavedView(
	vaultPath: string,
	views: ViewFile[],
	entries: VaultEntry[],
) {
	const [pinOverride, setPinOverride] = useState<{
		vaultPath: string;
		identity: PinnedViewIdentity | null;
	} | null>(null);
	const pinnedIdentity = pinOverride?.vaultPath === vaultPath
		? pinOverride.identity
		: loadPinnedViewIdentity(vaultPath);

	const pinnedView = useMemo(
		() => findPinnedView(views, pinnedIdentity, vaultPath),
		[pinnedIdentity, vaultPath, views],
	);

	const pinView = useCallback(
		(filename: string, rootPath?: string) => {
			const identity = { filename, rootPath: rootPath ?? vaultPath };
			withStorageFallback(
				() => localStorage.setItem(storageKey(vaultPath), JSON.stringify(identity)),
				undefined,
			);
			setPinOverride({ vaultPath, identity });
			trackEvent("saved_view_pinned");
		},
		[vaultPath],
	);

	const unpinView = useCallback(() => {
		withStorageFallback(() => localStorage.removeItem(storageKey(vaultPath)), undefined);
		setPinOverride({ vaultPath, identity: null });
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
