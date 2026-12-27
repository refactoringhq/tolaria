import { type AppLocale, translate } from "../../lib/i18n";
import {
	groupByValue,
	normalizeGroupValue,
	orderGroupValues,
} from "../../shared/collectionPresentation";
import type { VaultEntry, VaultPropertyValue } from "../../types";
import { settlePendingValues, withoutPendingValue } from "./optimisticDrop";

export const KANBAN_CARD_PREFIX = "card:";
export const KANBAN_COLUMN_PREFIX = "column:";

export type PropertyName = string;
export type ColumnValue = string;
export type NotePath = string;
export type DragId = string | number;

export type PendingMoves = ReadonlyMap<NotePath, ColumnValue>;

export function propertyValueFor(
	entry: VaultEntry,
	property: PropertyName,
): VaultPropertyValue | undefined {
	if (property === "status") return entry.status;
	return Object.entries(entry.properties).find(
		([key]) => key === property,
	)?.[1];
}

export function groupValueFor(
	entry: VaultEntry,
	property: PropertyName,
): ColumnValue {
	return normalizeGroupValue(propertyValueFor(entry, property));
}

export function groupEntries(
	entries: VaultEntry[],
	property: PropertyName,
	pending: PendingMoves = new Map(),
) {
	return groupByValue(
		entries,
		(entry) => groupValueFor(entry, property),
		(entry) => pending.get(entry.path),
	);
}

export const orderColumns = orderGroupValues;

/** Includes previously ordered stages when the board is configured to show empty columns. */
export function allStageColumns(
	values: Iterable<ColumnValue>,
	savedOrder: readonly ColumnValue[],
): ColumnValue[] {
	return orderGroupValues([...values, ...savedOrder], savedOrder);
}

/** Drops stages without cards, such as the always-present No value stage. */
export function columnsWithCards(
	columns: readonly ColumnValue[],
	grouped: ReadonlyMap<ColumnValue, readonly unknown[]>,
): ColumnValue[] {
	return columns.filter((group) => (grouped.get(group)?.length ?? 0) > 0);
}

export function toggleColumnValue(
	values: readonly ColumnValue[],
	group: ColumnValue,
): ColumnValue[] {
	return values.includes(group)
		? values.filter((value) => value !== group)
		: [...values, group];
}

export const visibleColumns = (
	columns: readonly ColumnValue[],
	hidden: readonly ColumnValue[],
) => columns.filter((group) => !hidden.includes(group));

export interface HiddenColumnSummary {
	group: ColumnValue;
	count: number;
}

export function hiddenColumnSummaries(
	columns: readonly ColumnValue[],
	hidden: readonly ColumnValue[],
	grouped: ReadonlyMap<ColumnValue, readonly unknown[]>,
): HiddenColumnSummary[] {
	return columns.flatMap((group) =>
		hidden.includes(group)
			? [{ group, count: grouped.get(group)?.length ?? 0 }]
			: [],
	);
}

export function moveColumn(
	columns: ColumnValue[],
	from: ColumnValue,
	to: ColumnValue,
): ColumnValue[] {
	const fromIndex = columns.indexOf(from);
	const toIndex = columns.indexOf(to);
	if (fromIndex === toIndex) return columns;
	if (fromIndex === -1) return columns;
	if (toIndex === -1) return columns;
	const next = columns.filter((value) => value !== from);
	next.splice(toIndex, 0, from);
	return next;
}

export function settlePendingMoves(
	pending: PendingMoves,
	entries: VaultEntry[],
	property: PropertyName,
): PendingMoves {
	return settlePendingValues(
		pending,
		entries,
		(entry) => groupValueFor(entry, property),
		Object.is,
	) as PendingMoves;
}

export function cardDisplayProperties(
	entry: VaultEntry,
	cardProperties: PropertyName[],
	typeEntryMap: Record<string, VaultEntry>,
	displayPropsOverride?: PropertyName[] | null,
): PropertyName[] {
	return cardProperties.length
		? cardProperties
		: displayPropsOverride?.length
			? displayPropsOverride
			: (typeEntryMap[entry.isA ?? ""]?.listPropertiesDisplay ?? []);
}

export const columnId = (group: ColumnValue): DragId =>
	`${KANBAN_COLUMN_PREFIX}${group}`;

export const cardId = (path: NotePath): DragId =>
	`${KANBAN_CARD_PREFIX}${path}`;

export function columnFromId(id: unknown): ColumnValue | undefined {
	if (typeof id !== "string" || !id.startsWith(KANBAN_COLUMN_PREFIX))
		return undefined;
	return id.slice(KANBAN_COLUMN_PREFIX.length);
}

export function isCardId(id: unknown): boolean {
	return typeof id === "string" && id.startsWith(KANBAN_CARD_PREFIX);
}

export const columnTitle = (group: ColumnValue, locale: AppLocale): string =>
	group || translate(locale, "layout.noValue");

export function columnLabel(
	title: string,
	count: number,
	locale: AppLocale,
): string {
	return count === 1
		? translate(locale, "layout.columnLabelOne", { column: title })
		: translate(locale, "layout.columnLabelMany", { column: title, count });
}

export function withoutPendingMove(
	pending: PendingMoves,
	path: NotePath,
	value: ColumnValue,
): PendingMoves {
	return withoutPendingValue(pending, path, value, Object.is) as PendingMoves;
}
