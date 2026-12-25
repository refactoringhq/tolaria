/** The stage settings a Kanban board remembers for one grouping property. */
export interface KanbanStageSettings {
	columnOrder: string[];
	collapsedColumns: string[];
	hiddenColumns: string[];
}

/** Stage settings of the grouping properties the board is not grouped by right now, keyed by property. */
export type StagesByGroup = Record<string, KanbanStageSettings>;

interface GroupStageState extends KanbanStageSettings {
	groupBy: string;
	stagesByGroup?: StagesByGroup;
}

const NO_STAGES: KanbanStageSettings = {
	columnOrder: [],
	collapsedColumns: [],
	hiddenColumns: [],
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

function textList(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function stageSettings(value: unknown): KanbanStageSettings {
	const source = isRecord(value) ? value : {};
	return {
		columnOrder: textList(source.columnOrder),
		collapsedColumns: textList(source.collapsedColumns),
		hiddenColumns: textList(source.hiddenColumns),
	};
}

function hasStages(stages: KanbanStageSettings): boolean {
	return Object.values(stages).some((list) => list.length > 0);
}

function withoutEmptyStages(entries: [string, KanbanStageSettings][]) {
	return entries.filter(([, stages]) => hasStages(stages));
}

/** Reads remembered stages from layout YAML, dropping malformed and empty entries. */
export function stagesByGroupFrom(value: unknown): StagesByGroup {
	if (!isRecord(value)) return {};
	return Object.fromEntries(
		withoutEmptyStages(
			Object.entries(value).map(([group, stages]) => [
				group,
				stageSettings(stages),
			]),
		),
	);
}

/** `{ stagesByGroup }` when any property has remembered stages, so boards without any keep their YAML unchanged. */
export function storedStagesByGroup(value: unknown): {
	stagesByGroup?: StagesByGroup;
} {
	const stagesByGroup = stagesByGroupFrom(value);
	return Object.keys(stagesByGroup).length > 0 ? { stagesByGroup } : {};
}

/**
 * Switching the grouping property puts the current stages away under the old property and brings back the
 * ones remembered for the new property, so a stage of one property is never a column (or drop target) of another.
 */
export function groupByChange(
	current: GroupStageState,
	groupBy: string,
): GroupStageState {
	if (groupBy === current.groupBy) return current;
	const remembered = stagesByGroupFrom(current.stagesByGroup);
	const next = new Map(Object.entries(remembered)).get(groupBy) ?? NO_STAGES;
	const rest = Object.entries({
		...remembered,
		[current.groupBy]: stageSettings(current),
	}).filter(([group]) => group !== groupBy);
	return {
		groupBy,
		...next,
		stagesByGroup: Object.fromEntries(withoutEmptyStages(rest)),
	};
}
