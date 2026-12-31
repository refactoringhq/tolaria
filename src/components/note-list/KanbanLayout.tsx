import "./KanbanLayout.css";
import {
	DndContext,
	DragOverlay,
	type DropAnimation,
	defaultDropAnimationSideEffects,
} from "@dnd-kit/core";
import {
	horizontalListSortingStrategy,
	SortableContext,
} from "@dnd-kit/sortable";
import { CaretDoubleLeft, CaretDoubleRight } from "@phosphor-icons/react";
import { useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import type {
	CollectionLayoutSharedProps,
	KanbanLayoutBindings,
} from "../../collections/layoutRegistry";
import { type AppLocale, translate } from "../../lib/i18n";
import { isWebBuild } from "../../utils/webBuild";
import { Switch } from "../ui/switch";
import { type KanbanCardContext, KanbanCardFace } from "./KanbanCard";
import {
	KanbanColumn,
	type KanbanColumnActions,
	KanbanColumnHeader,
} from "./KanbanColumn";
import { KanbanHiddenColumns } from "./KanbanHiddenColumns";
import {
	allStageColumns,
	columnId,
	columnsWithCards,
	columnTitle,
	groupEntries,
	hiddenColumnSummaries,
	orderColumns,
	visibleColumns,
} from "./kanbanModel";
import {
	stackedKanbanCollisionDetection,
	useKanbanColumnStack,
} from "./useKanbanColumnStack";
import {
	type KanbanActiveItem,
	useKanbanDrag,
	useKanbanSensors,
	usePendingMoves,
} from "./useKanbanDrag";

type KanbanLayoutProps = CollectionLayoutSharedProps & KanbanLayoutBindings;

const SETTLE_DROP_ANIMATION: DropAnimation = {
	duration: 220,
	easing: "cubic-bezier(0.2, 0.9, 0.3, 1)",
	sideEffects: defaultDropAnimationSideEffects({
		className: { dragOverlay: "kanban-overlay--dropping" },
		styles: { active: { opacity: "0" } },
	}),
};

function KanbanDragPreview({
	active,
	context,
	locale,
	cardCount,
}: {
	active: KanbanActiveItem;
	context: KanbanCardContext;
	locale: AppLocale;
	cardCount: number;
}) {
	if (active?.kind === "card") {
		return (
			<div className="kanban-drag-lift">
				<KanbanCardFace
					entry={active.entry}
					context={context}
					className="kanban-card--lifted"
				/>
			</div>
		);
	}
	if (active?.kind === "column") {
		return (
			<div className="kanban-drag-lift kanban-column-drag-preview flex h-11 items-center rounded-xl bg-muted px-4 shadow-lg">
				<KanbanColumnHeader
					title={columnTitle(active.group, locale)}
					count={cardCount}
				/>
			</div>
		);
	}
	return null;
}

function activeColumnSize(
	active: KanbanActiveItem,
	grouped: Map<string, unknown[]>,
): number {
	if (active?.kind !== "column") return 0;
	return grouped.get(active.group)?.length ?? 0;
}

type ColumnActionProps = Pick<
	KanbanLayoutProps,
	"onToggleColumnCollapsed" | "onToggleColumnHidden"
>;

/** Stable column actions that always call the latest handlers, so memoized columns skip re-rendering. */
function useColumnActions(props: ColumnActionProps): KanbanColumnActions {
	const latest = useRef(props);
	useLayoutEffect(() => {
		latest.current = props;
	});
	return useMemo(
		() => ({
			onToggleCollapsed: (group) =>
				latest.current.onToggleColumnCollapsed(group),
			onToggleHidden: (group) => latest.current.onToggleColumnHidden(group),
		}),
		[],
	);
}

type KanbanColumnStateInput = Pick<
	KanbanLayoutProps,
	"entries" | "groupBy" | "columnOrder" | "hiddenColumns"
> & { pending: ReturnType<typeof usePendingMoves>[0] };

function useKanbanColumns({
	entries,
	groupBy,
	columnOrder,
	hiddenColumns,
	pending,
}: KanbanColumnStateInput) {
	const grouped = useMemo(
		() => groupEntries(entries, groupBy, pending),
		[entries, groupBy, pending],
	);
	const columns = useMemo(
		() => orderColumns(grouped.keys(), columnOrder),
		[columnOrder, grouped],
	);
	const shownColumns = useMemo(
		() => visibleColumns(columns, hiddenColumns),
		[columns, hiddenColumns],
	);
	return { grouped, columns, shownColumns };
}

interface EmptyStageToggleProps {
	columns: string[];
	locale: AppLocale;
	showEmptyColumns: boolean;
	onChange: (show: boolean, columns: string[]) => void;
}

function EmptyStageToggle({
	columns,
	locale,
	showEmptyColumns,
	onChange,
}: EmptyStageToggleProps) {
	const label = translate(locale, "layout.showEmptyStages");
	return (
		<div className="relative inline-flex shrink-0 self-start items-center gap-2 px-3 py-2 text-xs text-muted-foreground peer-data-[more-left]/board:pl-10 peer-data-[more-right]/board:pl-10 peer-data-[more-right]/board:self-stretch peer-data-[more-left]/board:[&>.earlier]:block peer-data-[more-right]/board:[&>.later]:block">
			{!isWebBuild() && (
				<>
					<CaretDoubleLeft
						aria-hidden
						weight="bold"
						size={20}
						className="earlier pointer-events-none absolute left-3 hidden text-primary"
					/>
					<CaretDoubleRight
						aria-hidden
						weight="bold"
						size={20}
						className="later pointer-events-none absolute right-14 hidden text-primary"
					/>
				</>
			)}
			<span>{label}</span>
			<Switch
				aria-label={label}
				data-testid="kanban-show-empty-stages"
				checked={showEmptyColumns}
				touchTarget
				onCheckedChange={(show) => onChange(show, columns)}
			/>
		</div>
	);
}

interface DisplayedKanbanColumnsInput {
	columns: string[];
	grouped: ReturnType<typeof groupEntries>;
	discoveredColumns: Iterable<string>;
	columnOrder: string[];
	hiddenColumns: string[];
	showEmptyColumns: boolean;
}

function useDisplayedKanbanColumns({
	columns,
	grouped,
	discoveredColumns,
	columnOrder,
	hiddenColumns,
	showEmptyColumns,
}: DisplayedKanbanColumnsInput) {
	const stageOrder = showEmptyColumns
		? allStageColumns([...columns, ...discoveredColumns], columnOrder)
		: columns;
	const displayColumns = showEmptyColumns
		? stageOrder
		: columnsWithCards(stageOrder, grouped);
	return {
		stageOrder,
		displayColumns,
		displayShownColumns: visibleColumns(displayColumns, hiddenColumns),
	};
}

interface KanbanBoardDragInput {
	groupBy: string;
	columns: string[];
	pending: ReturnType<typeof usePendingMoves>[0];
	setPending: ReturnType<typeof usePendingMoves>[1];
	onMove: KanbanLayoutProps["onMove"];
	onColumnOrderChange: KanbanLayoutProps["onColumnOrderChange"];
	grouped: ReturnType<typeof groupEntries>;
}

function useKanbanBoardDrag({
	groupBy,
	columns,
	pending,
	setPending,
	onMove,
	onColumnOrderChange,
	grouped,
}: KanbanBoardDragInput) {
	const sensors = useKanbanSensors();
	const drag = useKanbanDrag({
		groupBy,
		columns,
		pending,
		setPending,
		onMove,
		onColumnOrderChange,
	});
	return {
		sensors,
		drag,
		activeColumnCount: activeColumnSize(drag.active, grouped),
		cardTarget: drag.crossColumnDrop ? drag.overGroup : undefined,
	};
}

function useKanbanBoardColumns(
	props: KanbanLayoutProps,
	pending: ReturnType<typeof usePendingMoves>[0],
) {
	const { entries, groupBy, columnOrder, hiddenColumns, showEmptyColumns } =
		props;
	const discoveredColumns = useMemo(
		() => Array.from(groupEntries(props.allEntries, groupBy).keys()),
		[props.allEntries, groupBy],
	);
	const state = useKanbanColumns({
		entries,
		groupBy,
		columnOrder,
		hiddenColumns,
		pending,
	});
	return {
		grouped: state.grouped,
		...useDisplayedKanbanColumns({
			columns: state.columns,
			grouped: state.grouped,
			discoveredColumns,
			columnOrder,
			hiddenColumns,
			showEmptyColumns,
		}),
	};
}

interface KanbanBoardProps {
	columns: string[];
	shownColumns: string[];
	grouped: ReturnType<typeof groupEntries>;
	hiddenColumns: string[];
	context: KanbanCardContext;
	locale: AppLocale;
	groupBy: string;
	selectedNotePath: string | null | undefined;
	droppedPath: string | null;
	cardTarget: string | undefined;
	collapsedColumns: string[];
	actions: KanbanColumnActions;
	showEmptyColumns: boolean;
	onShowEmptyColumnsChange: (show: boolean, currentColumns: string[]) => void;
}

function KanbanBoard(props: KanbanBoardProps) {
	const {
		columns,
		shownColumns,
		grouped,
		hiddenColumns,
		context,
		locale,
		groupBy,
		selectedNotePath,
		droppedPath,
		cardTarget,
		collapsedColumns,
		actions,
	} = props;
	const boardRef = useRef<HTMLElement>(null);
	const trackRef = useRef<HTMLDivElement>(null);
	useKanbanColumnStack(boardRef, trackRef, shownColumns);
	return (
		<section
			ref={boardRef}
			className="kanban-board kanban-scroll peer/board relative flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden"
			data-testid="kanban-board"
			aria-label={translate(locale, "layout.boardLabel", {
				property: groupBy,
			})}
		>
			<div ref={trackRef} className="kanban-track flex w-max shrink-0 gap-3">
				<SortableContext
					items={shownColumns.map(columnId)}
					strategy={horizontalListSortingStrategy}
				>
					{shownColumns.map((group) => (
						<KanbanColumn
							key={group || "__empty"}
							group={group}
							cards={grouped.get(group) ?? []}
							context={context}
							locale={locale}
							selectedNotePath={selectedNotePath}
							droppedPath={droppedPath}
							isCardTarget={cardTarget === group}
							collapsed={collapsedColumns.includes(group)}
							actions={actions}
						/>
					))}
				</SortableContext>
				<KanbanHiddenColumns
					hidden={hiddenColumnSummaries(columns, hiddenColumns, grouped)}
					locale={locale}
					onShow={actions.onToggleHidden}
				/>
			</div>
		</section>
	);
}

function useKanbanBoardState(props: KanbanLayoutProps) {
	const { entries, groupBy, locale, selectedNotePath } = props;
	const { onColumnOrderChange, onMove, collapsedColumns, hiddenColumns } =
		props;
	const [pending, setPending] = usePendingMoves(entries, groupBy);
	const { grouped, stageOrder, displayColumns, displayShownColumns } =
		useKanbanBoardColumns(props, pending);
	const columnActions = useColumnActions(props);
	const { sensors, drag, activeColumnCount, cardTarget } = useKanbanBoardDrag({
		groupBy,
		columns: stageOrder,
		pending,
		setPending,
		onMove,
		onColumnOrderChange,
		grouped,
	});
	const context = useKanbanCardContext(props);
	return {
		drag,
		sensors,
		activeColumnCount,
		stageOrder,
		board: {
			columns: displayColumns,
			shownColumns: displayShownColumns,
			grouped,
			hiddenColumns,
			context,
			locale,
			groupBy,
			selectedNotePath,
			droppedPath: drag.droppedPath,
			cardTarget,
			collapsedColumns,
			actions: columnActions,
			showEmptyColumns: props.showEmptyColumns,
			onShowEmptyColumnsChange: props.onShowEmptyColumnsChange,
		} satisfies KanbanBoardProps,
	};
}

export function KanbanLayout(props: KanbanLayoutProps) {
	const { drag, sensors, activeColumnCount, stageOrder, board } =
		useKanbanBoardState(props);

	return (
		<DndContext
			sensors={sensors}
			collisionDetection={stackedKanbanCollisionDetection}
			onDragStart={drag.onDragStart}
			onDragOver={drag.onDragOver}
			onDragEnd={drag.onDragEnd}
			onDragCancel={drag.onDragCancel}
		>
			<KanbanBoard {...board} />
			<EmptyStageToggle
				columns={stageOrder}
				locale={board.locale}
				showEmptyColumns={board.showEmptyColumns}
				onChange={board.onShowEmptyColumnsChange}
			/>
			{createPortal(
				<DragOverlay
					dropAnimation={drag.crossColumnDrop ? null : SETTLE_DROP_ANIMATION}
					zIndex={12000}
					style={{ pointerEvents: "none" }}
				>
					<KanbanDragPreview
						active={drag.active}
						context={board.context}
						locale={board.locale}
						cardCount={activeColumnCount}
					/>
				</DragOverlay>,
				document.body,
			)}
		</DndContext>
	);
}

function useKanbanCardContext(props: KanbanLayoutProps): KanbanCardContext {
	const {
		allEntries,
		displayPropsOverride,
		locale,
		onMove,
		onOpen,
		properties,
		typeEntryMap,
	} = props;
	const movable = onMove !== undefined;
	return useMemo(
		() => ({
			cardProperties: properties,
			allEntries,
			typeEntryMap,
			displayPropsOverride,
			cardRole: translate(locale, "layout.cardRole"),
			movable,
			onOpen,
		}),
		[
			allEntries,
			displayPropsOverride,
			locale,
			movable,
			onOpen,
			properties,
			typeEntryMap,
		],
	);
}
