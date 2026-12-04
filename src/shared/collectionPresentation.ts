import type { ViewDefinition } from "../utils/viewSchema";

type Presentation = NonNullable<ViewDefinition["presentation"]>;
type GroupableValue = string;

export type CollectionLayoutSelection =
	| { kind: "filter"; filter: string }
	| { kind: "sectionGroup"; type: string }
	| { kind: "folder"; path: string }
	| { kind: "view"; filename: string }
	| { kind: "entity"; path: string };

export function resolveCollectionLayoutKey(
	selection: CollectionLayoutSelection,
): string {
	if (selection.kind === "filter") return `builtin:${selection.filter}`;
	if (selection.kind === "sectionGroup") return `type:${selection.type}`;
	if (selection.kind === "folder") return `folder:${selection.path}`;
	if (selection.kind === "view") return `view:${selection.filename}`;
	return `neighborhood:${selection.path}`;
}

export function normalizeGroupValue(value: unknown): GroupableValue {
	if (Array.isArray(value)) return value.join(", ");
	return value === null || value === undefined ? "" : String(value);
}

export function groupByValue<T>(
	items: readonly T[],
	valueFor: (item: T) => GroupableValue,
	pendingValueFor: (item: T) => GroupableValue | undefined = () => undefined,
): Map<GroupableValue, T[]> {
	const groups = new Map<GroupableValue, T[]>();
	for (const item of items) {
		const value = pendingValueFor(item) ?? valueFor(item);
		const group = groups.get(value) ?? [];
		group.push(item);
		groups.set(value, group);
	}
	return groups;
}

export function orderGroupValues(
	groupValues: Iterable<GroupableValue>,
	savedOrder: readonly GroupableValue[],
): GroupableValue[] {
	const values = new Set([...groupValues, ""]);
	const ordered = savedOrder.filter((value) => values.has(value));
	const placed = new Set(ordered);
	const remaining = [...values]
		.filter((value) => value !== "" && !placed.has(value))
		.sort((left, right) => left.localeCompare(right));
	return [...ordered, ...remaining, ...(placed.has("") ? [] : [""])];
}

export function encodeCollectionLayoutKey(collection: string): string {
	const bytes = new TextEncoder().encode(collection);
	const alphabet =
		"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	let encoded = "";
	for (let index = 0; index < bytes.length; index += 3) {
		const first = bytes[index];
		const second = bytes[index + 1];
		const third = bytes[index + 2];
		encoded += alphabet[first >> 2];
		encoded += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
		if (second !== undefined)
			encoded += alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
		if (third !== undefined) encoded += alphabet[third & 63];
	}
	return encoded;
}

export function parseCollectionPresentation(
	value: unknown,
): Presentation | undefined {
	if (!isRecord(value) || !isPresentationType(value.type)) return undefined;
	return {
		type: value.type,
		groupBy: optionalText(value.groupBy),
		properties: textList(value.properties),
		columnOrder: textList(value.columnOrder),
		collapsedColumns: textList(value.collapsedColumns),
		hiddenColumns: textList(value.hiddenColumns),
	};
}

export function parseKanbanPresentation(
	value: unknown,
): (Omit<Presentation, "type"> & { type: "kanban" }) | null {
	const presentation = parseCollectionPresentation(value);
	if (presentation?.type !== "kanban") return null;
	return {
		type: "kanban",
		groupBy: presentation.groupBy,
		properties: presentation.properties ?? [],
		columnOrder: presentation.columnOrder ?? [],
		collapsedColumns: presentation.collapsedColumns ?? [],
		hiddenColumns: presentation.hiddenColumns ?? [],
	};
}

function isPresentationType(value: unknown): value is Presentation["type"] {
	return (
		value === "list" ||
		value === "kanban" ||
		value === "calendar" ||
		value === "graph"
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalText(value: unknown): string | null {
	return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function textList(value: unknown): string[] | undefined {
	return Array.isArray(value) ? value.map(String) : undefined;
}
