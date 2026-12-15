import { useCallback, useMemo, useState } from "react";
import { trackEvent } from "../lib/telemetry";
import type { FilterCondition, FilterNode, VaultEntry, ViewFile } from "../types";
import { filterEntriesForViewFile } from "../utils/noteListHelpers";
import { entriesForPinnedFavorite } from "../utils/pinnedFavoriteScope";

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

/** A pinned favorite is stored by note path; a pinned view by filename and root. */
interface PinnedFavoriteIdentity {
	favoritePath: string;
}

type PinnedIdentity = PinnedViewIdentity | PinnedFavoriteIdentity;

function isFavoriteIdentity(identity: PinnedIdentity | null): identity is PinnedFavoriteIdentity {
	return !!identity && "favoritePath" in identity;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function structuredPinnedIdentity(parsed: Record<string, unknown>): PinnedIdentity | null {
	if (typeof parsed.favoritePath === "string") return { favoritePath: parsed.favoritePath };
	if (typeof parsed.filename !== "string") return null;
	if (typeof parsed.rootPath !== "string") return null;
	return { filename: parsed.filename, rootPath: parsed.rootPath };
}

function parsePinnedIdentity(stored: string): PinnedIdentity | null {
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

function loadPinnedIdentity(vaultPath: string): PinnedIdentity | null {
	if (!vaultPath) return null;
	const stored = withStorageFallback(() => localStorage.getItem(storageKey(vaultPath)), null);
	return stored ? parsePinnedIdentity(stored) : null;
}

function findPinnedView(
	views: ViewFile[],
	identity: PinnedIdentity | null,
	vaultPath: string,
): ViewFile | null {
	if (!identity || isFavoriteIdentity(identity)) return null;
	const matchingViews = views.filter((view) => view.filename === identity.filename);
	if (identity.legacy) return matchingViews.length === 1 ? matchingViews[0] : null;
	return matchingViews.find((view) =>
		(view.rootPath ?? view.workspace?.path ?? vaultPath) === identity.rootPath,
	) ?? null;
}

function findPinnedFavorite(entries: VaultEntry[], identity: PinnedIdentity | null): VaultEntry | null {
	if (!isFavoriteIdentity(identity)) return null;
	return entries.find((entry) =>
		entry.path === identity.favoritePath && entry.favorite && !entry.archived,
	) ?? null;
}

function scopeEntries(entries: VaultEntry[], pinnedView: ViewFile | null, pinnedFavorite: VaultEntry | null) {
	if (pinnedView) return filterEntriesForViewFile(entries, pinnedView);
	if (pinnedFavorite) return entriesForPinnedFavorite(pinnedFavorite, entries);
	return entries;
}

interface PinOverride {
	vaultPath: string;
	identity: PinnedIdentity | null;
}

/** Pin, replace and unpin the single pinned item, persisted per vault. */
function usePinActions(
	vaultPath: string,
	favoriteIsPinned: boolean,
	setPinOverride: (override: PinOverride) => void,
) {
	const storePin = useCallback(
		(identity: PinnedIdentity) => {
			withStorageFallback(
				() => localStorage.setItem(storageKey(vaultPath), JSON.stringify(identity)),
				undefined,
			);
			setPinOverride({ vaultPath, identity });
		},
		[setPinOverride, vaultPath],
	);

	const pinView = useCallback(
		(filename: string, rootPath?: string) => {
			storePin({ filename, rootPath: rootPath ?? vaultPath });
			trackEvent("saved_view_pinned");
		},
		[storePin, vaultPath],
	);

	const pinFavorite = useCallback(
		(favoritePath: string) => {
			storePin({ favoritePath });
			trackEvent("favorite_pinned");
		},
		[storePin],
	);

	const unpinView = useCallback(() => {
		withStorageFallback(() => localStorage.removeItem(storageKey(vaultPath)), undefined);
		setPinOverride({ vaultPath, identity: null });
		trackEvent(favoriteIsPinned ? "favorite_unpinned" : "saved_view_unpinned");
	}, [favoriteIsPinned, setPinOverride, vaultPath]);

	return { pinView, pinFavorite, unpinView };
}

export function usePinnedSavedView(
	vaultPath: string,
	views: ViewFile[],
	entries: VaultEntry[],
) {
	const [pinOverride, setPinOverride] = useState<PinOverride | null>(null);
	const pinnedIdentity = pinOverride?.vaultPath === vaultPath
		? pinOverride.identity
		: loadPinnedIdentity(vaultPath);

	const pinnedView = useMemo(
		() => findPinnedView(views, pinnedIdentity, vaultPath),
		[pinnedIdentity, vaultPath, views],
	);
	const pinnedFavorite = useMemo(
		() => findPinnedFavorite(entries, pinnedIdentity),
		[entries, pinnedIdentity],
	);
	const { pinView, pinFavorite, unpinView } = usePinActions(
		vaultPath,
		isFavoriteIdentity(pinnedIdentity),
		setPinOverride,
	);

	const scopedEntries = useMemo(
		() => scopeEntries(entries, pinnedView, pinnedFavorite),
		[entries, pinnedFavorite, pinnedView],
	);
	const creationType = useMemo(() => creationTypeForView(pinnedView), [pinnedView]);
	const creationProperties = useMemo(() => creationPropertiesForView(pinnedView), [pinnedView]);

	return {
		pinnedView,
		pinnedFavorite,
		isPinned: !!pinnedView || !!pinnedFavorite,
		creationType,
		creationProperties,
		pinView,
		pinFavorite,
		unpinView,
		scopedEntries,
	};
}
