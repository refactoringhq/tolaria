export type FilterOp =
	| "after"
	| "any_of"
	| "before"
	| "contains"
	| "equals"
	| "is_empty"
	| "is_not_empty"
	| "none_of"
	| "not_contains"
	| "not_equals";

export interface FilterCondition {
	field: string;
	op: FilterOp;
	regex?: boolean;
	value?: unknown;
}

export type FilterGroup = { all: FilterNode[] } | { any: FilterNode[] };
export type FilterNode = FilterCondition | FilterGroup;

export interface ViewDefinition {
	name: string;
	icon: string | null;
	color: string | null;
	/** Display order for saved Views in sidebar/list surfaces (lower = higher). */
	order?: number | null;
	sort: string | null;
	listPropertiesDisplay?: string[];
	filters: FilterGroup;
	presentation?: {
		type: "list" | "kanban" | "calendar" | "graph";
		sort?: string | null;
		groupBy?: string | null;
		properties?: string[];
		/** Legacy "hide all properties" flag; ignored, and dropped on the next save. */
		showProperties?: boolean;
		columnOrder?: string[];
		collapsedColumns?: string[];
		hiddenColumns?: string[];
		showEmptyColumns?: boolean;
		/** Kanban stages remembered for the grouping properties the board is not grouped by right now. */
		stagesByGroup?: Record<
			string,
			{
				columnOrder: string[];
				collapsedColumns: string[];
				hiddenColumns: string[];
			}
		>;
		dateProperty?: string | null;
		endDateProperty?: string | null;
		view?: "month" | "week" | "quarter" | "year";
		showWeekends?: boolean;
		showIcons?: boolean;
		showWeekNumbers?: boolean;
		showWikiLinks?: boolean;
		hiddenRelationships?: string[];
		hiddenTypes?: string[];
		showOrphans?: boolean;
		showLabels?: boolean;
	};
}

export interface ViewFileCore {
	filename: string;
	definition: ViewDefinition;
}
