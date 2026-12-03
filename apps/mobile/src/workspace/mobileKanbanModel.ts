import type { MobileNote, MobilePropertyValue } from "./mobileWorkspaceModel";

export type MobileKanbanPresentation = {
	type: "kanban";
	groupBy?: string | null;
	properties?: string[];
	columnOrder?: string[];
	collapsedColumns?: string[];
	hiddenColumns?: string[];
};

export type MobileKanbanColumn = {
	value: string;
	notes: MobileNote[];
};

export function mobileKanbanColumnWidth(
	boardWidth: number,
	spacing: number,
	tablet: boolean,
) {
	return tablet ? Math.max(168, (boardWidth - spacing * 3) / 2) : boardWidth;
}

export function mobileKanbanColumnIndex(
	contentOffsetX: number,
	columnWidth: number,
	columnCount: number,
) {
	if (columnWidth <= 0 || columnCount <= 0) return 0;
	return Math.max(
		0,
		Math.min(columnCount - 1, Math.round(contentOffsetX / columnWidth)),
	);
}

export function mobileKanbanPresentation(
	value: unknown,
): MobileKanbanPresentation | null {
	if (!isRecord(value) || value.type !== "kanban") return null;
	return {
		type: "kanban",
		groupBy: optionalText(value.groupBy),
		properties: stringList(value.properties),
		columnOrder: stringList(value.columnOrder),
		collapsedColumns: stringList(value.collapsedColumns),
		hiddenColumns: stringList(value.hiddenColumns),
	};
}

export function mobileKanbanColumns(
	notes: MobileNote[],
	presentation: MobileKanbanPresentation,
): MobileKanbanColumn[] {
	const grouped = new Map<string, MobileNote[]>();
	const property = presentation.groupBy || "status";
	for (const note of notes) {
		const value = mobileKanbanGroupValue(note, property);
		grouped.set(value, [...(grouped.get(value) ?? []), note]);
	}

	const values = [...grouped.keys()]
		.filter(Boolean)
		.sort((left, right) => left.localeCompare(right));
	const columnOrder = presentation.columnOrder ?? [];
	const configured = columnOrder.filter(
		(value) => value !== "" && values.includes(value),
	);
	const ordered = [
		...configured,
		...values.filter((value) => !configured.includes(value)),
		"",
	];
	const hidden = new Set(presentation.hiddenColumns ?? []);
	return ordered
		.filter((value) => !hidden.has(value))
		.map((value) => ({ value, notes: grouped.get(value) ?? [] }));
}

export function mobileKanbanGroupValue(
	note: MobileNote,
	property: string,
): string {
	const value = propertyValue(note, property);
	if (Array.isArray(value)) return value.join(", ");
	return value === undefined || value === null ? "" : String(value);
}

function propertyValue(
	note: MobileNote,
	property: string,
): MobilePropertyValue | undefined {
	if (property === "status") return note.status || undefined;
	return note.properties?.find((item) => item.key === property)?.value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalText(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value : null;
}

function stringList(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}
