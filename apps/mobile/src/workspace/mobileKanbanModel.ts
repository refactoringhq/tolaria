import {
	groupByValue,
	normalizeGroupValue,
	orderGroupValues,
	parseKanbanPresentation,
} from "../../../../src/shared/collectionPresentation";
import type { MobileNote, MobilePropertyValue } from "./mobileWorkspaceModel";

export type MobileKanbanPresentation = NonNullable<
	ReturnType<typeof parseKanbanPresentation>
>;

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
	return parseKanbanPresentation(value);
}

export function mobileKanbanColumns(
	notes: MobileNote[],
	presentation: MobileKanbanPresentation,
): MobileKanbanColumn[] {
	const property = presentation.groupBy || "status";
	const grouped = groupByValue(notes, (note) =>
		mobileKanbanGroupValue(note, property),
	);
	const columnValues = presentation.showEmptyColumns
		? [...grouped.keys(), ...(presentation.columnOrder ?? [])]
		: grouped.keys();
	const ordered = orderGroupValues(
		columnValues,
		presentation.columnOrder ?? [],
	);
	const hidden = new Set(presentation.hiddenColumns ?? []);
	return ordered
		.filter((value) => !hidden.has(value))
		.map((value) => ({ value, notes: grouped.get(value) ?? [] }));
}

export function mobileKanbanGroupValue(
	note: MobileNote,
	property: string,
): string {
	return normalizeGroupValue(propertyValue(note, property));
}

function propertyValue(
	note: MobileNote,
	property: string,
): MobilePropertyValue | undefined {
	if (property === "status") return note.status || undefined;
	return note.properties?.find((item) => item.key === property)?.value;
}
