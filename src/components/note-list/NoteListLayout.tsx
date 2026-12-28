import { useState } from "react";
import { useDeletedNotesOffered } from "../../hooks/useDeletedNotes";
import { translate } from "../../lib/i18n";
import { BulkActionBar } from "../BulkActionBar";
import { CollectionLayoutBody } from "./CollectionLayoutBody";
import { LayoutHeaderControls } from "./CollectionLayoutHeader";
import { CalendarHeaderSlot } from "./calendar/useCalendarNavigation";
import { FilterPills } from "./FilterPills";
import { layoutPropertyPicker } from "./kanbanCardFieldsPicker";
import { LayoutEditorPanelClose } from "./LayoutEditorPanel";
import { NoteListHeader } from "./NoteListHeader";
import { EntityView, ListView } from "./NoteListViews";
import {
	type CollectionLayoutState,
	useCollectionLayout,
} from "./useCollectionLayout";
import { useLayoutPanelOutsideClose } from "./useLayoutPanelOutsideClose";
import { useListTitle } from "./useListTitle";
import type { useNoteListModel } from "./useNoteListModel";

type NoteListLayoutProps = ReturnType<typeof useNoteListModel> & {
	handleBulkOrganize?: () => void;
};

type NoteListContentProps = Omit<
	NoteListLayoutProps,
	| "noteListPanelRef"
	| "handleNoteListPanelBlurCapture"
	| "handleNoteListPanelFocusCapture"
>;

const NOTE_LIST_LOADING_ROWS = [
	{ id: "wide", title: 184, line: 254, selected: false },
	{ id: "selected", title: 142, line: 220, selected: true },
	{ id: "short", title: 98, line: 242, selected: false },
	{ id: "long", title: 212, line: 198, selected: false },
];

function NoteListLoadingBar({ width }: { width: number }) {
	return (
		<span
			aria-hidden="true"
			className="block h-4 rounded bg-muted"
			style={{ width }}
		/>
	);
}

function NoteListLoadingRow({
	title,
	line,
	selected,
}: {
	title: number;
	line: number;
	selected: boolean;
}) {
	return (
		<div
			className="border-b border-border"
			style={{
				padding: "12px 12px 10px",
				background: selected ? "var(--accent-green-light)" : undefined,
			}}
		>
			<div className="mb-3 flex items-start justify-between gap-3">
				<NoteListLoadingBar width={title} />
				<span
					aria-hidden="true"
					className="h-4 w-4 shrink-0 rounded bg-muted"
				/>
			</div>
			<div className="flex flex-col gap-2">
				<NoteListLoadingBar width={line} />
				<NoteListLoadingBar width={Math.round(line * 0.72)} />
			</div>
			<div className="mt-3 flex items-center justify-between">
				<NoteListLoadingBar width={44} />
				<NoteListLoadingBar width={82} />
			</div>
		</div>
	);
}

function NoteListLoadingSkeleton() {
	return (
		<div data-testid="note-list-loading-skeleton" className="animate-pulse">
			{NOTE_LIST_LOADING_ROWS.map((row) => (
				<NoteListLoadingRow key={row.id} {...row} />
			))}
		</div>
	);
}

function MultiSelectBar({
	multiSelect,
	isArchivedView,
	handleBulkOrganize,
	handleBulkArchive,
	handleBulkDeletePermanently,
	handleBulkUnarchive,
	locale,
}: Pick<
	NoteListLayoutProps,
	| "locale"
	| "multiSelect"
	| "isArchivedView"
	| "handleBulkOrganize"
	| "handleBulkArchive"
	| "handleBulkDeletePermanently"
	| "handleBulkUnarchive"
>) {
	const restorable = useDeletedNotesOffered();
	if (!multiSelect.isMultiSelecting) return null;

	return (
		<BulkActionBar
			count={multiSelect.selectedPaths.size}
			isArchivedView={isArchivedView}
			onOrganize={handleBulkOrganize}
			onArchive={handleBulkArchive}
			onDelete={handleBulkDeletePermanently}
			deleteLabel={
				restorable ? translate(locale, "deletedNotes.bulkDelete") : undefined
			}
			onUnarchive={handleBulkUnarchive}
			onClear={multiSelect.clear}
		/>
	);
}

type NoteListEntriesProps = Pick<
	NoteListLayoutProps,
	| "entitySelection"
	| "searchedGroups"
	| "query"
	| "collapsedGroups"
	| "sortPrefs"
	| "toggleGroup"
	| "handleSortChange"
	| "renderItem"
	| "isArchivedView"
	| "isChangesView"
	| "isInboxView"
	| "modifiedFilesError"
	| "searched"
	| "noteListVirtuosoRef"
	| "locale"
	| "loading"
	| "showFilterPills"
>;

function NoteListContent({ options }: { options: NoteListEntriesProps }) {
	const {
		entitySelection,
		searchedGroups,
		query,
		collapsedGroups,
		sortPrefs,
		toggleGroup,
		handleSortChange,
		renderItem,
		isArchivedView,
		isChangesView,
		isInboxView,
		modifiedFilesError,
		searched,
		noteListVirtuosoRef,
		locale,
	} = options;
	return (
		<div className="flex-1 overflow-hidden" style={{ minHeight: 0 }}>
			{options.loading ? (
				<NoteListLoadingSkeleton />
			) : entitySelection ? (
				<EntityView
					entity={entitySelection.entry}
					groups={searchedGroups}
					query={query}
					collapsedGroups={collapsedGroups}
					sortPrefs={sortPrefs}
					onToggleGroup={toggleGroup}
					onSortChange={handleSortChange}
					renderItem={renderItem}
					locale={locale}
				/>
			) : (
				<ListView
					isArchivedView={isArchivedView}
					isChangesView={isChangesView}
					isInboxView={isInboxView}
					changesError={modifiedFilesError}
					searched={searched}
					query={query}
					renderItem={renderItem}
					virtuosoRef={noteListVirtuosoRef}
					locale={locale}
					hasBottomOverlay={options.showFilterPills}
				/>
			)}
		</div>
	);
}

type NoteListBodyProps = Pick<
	NoteListLayoutProps,
	| "handleListKeyDown"
	| "noteListContainerRef"
	| "handleNoteListBlur"
	| "handleNoteListFocus"
	| "focusNoteList"
	| "noteListVirtuosoRef"
	| "entitySelection"
	| "searchedGroups"
	| "query"
	| "collapsedGroups"
	| "sortPrefs"
	| "toggleGroup"
	| "handleSortChange"
	| "renderItem"
	| "isArchivedView"
	| "isChangesView"
	| "isInboxView"
	| "modifiedFilesError"
	| "searched"
	| "locale"
	| "showFilterPills"
	| "noteListFilter"
	| "filterCounts"
	| "onNoteListFilterChange"
	| "handleCreateNote"
	| "loading"
>;

export function NoteListBody(options: NoteListBodyProps) {
	const {
		handleListKeyDown,
		noteListContainerRef,
		handleNoteListBlur,
		handleNoteListFocus,
		focusNoteList,
		locale,
		showFilterPills,
		noteListFilter,
		filterCounts,
		onNoteListFilterChange,
		handleCreateNote,
	} = options;
	return (
		<div
			ref={noteListContainerRef}
			className="relative flex flex-1 flex-col overflow-hidden outline-none"
			style={{ minHeight: 0 }}
			role="listbox"
			aria-label="Notes"
			tabIndex={0}
			onBlur={handleNoteListBlur}
			onKeyDown={handleListKeyDown}
			onFocus={handleNoteListFocus}
			onClickCapture={focusNoteList}
			data-testid="note-list-container"
		>
			<NoteListContent options={options} />
			{showFilterPills && (
				<FilterPills
					active={noteListFilter}
					counts={filterCounts}
					onChange={onNoteListFilterChange}
					onCreate={handleCreateNote}
					locale={locale}
				/>
			)}
		</div>
	);
}

type NoteListLayoutHeaderProps = Pick<
	NoteListLayoutProps,
	| "title"
	| "selection"
	| "typeDocument"
	| "isEntityView"
	| "isChangesView"
	| "listSort"
	| "listDirection"
	| "customProperties"
	| "gitRepositories"
	| "selectedGitRepositoryPath"
	| "onGitRepositoryChange"
	| "locale"
	| "sidebarCollapsed"
	| "searchVisible"
	| "search"
	| "isSearching"
	| "searchInputRef"
	| "propertyPicker"
	| "handleSortChange"
	| "handleCreateNote"
	| "onOpenType"
	| "toggleSearch"
	| "setSearch"
	| "handleSearchKeyDown"
> & {
	layoutControls?: React.ReactNode;
	leadingActions?: React.ReactNode;
	hasBottomCreate: boolean;
};

function NoteListLayoutHeader(options: NoteListLayoutHeaderProps) {
	const {
		selection,
		hasBottomCreate,
		handleSortChange,
		handleCreateNote,
		toggleSearch,
		setSearch,
		handleSearchKeyDown,
		...headerProps
	} = options;
	const title = useListTitle(options.title, selection, options.locale);
	return (
		<NoteListHeader
			{...headerProps}
			title={title}
			onSortChange={handleSortChange}
			onCreateNote={hasBottomCreate ? undefined : handleCreateNote}
			onToggleSearch={toggleSearch}
			onSearchChange={setSearch}
			onSearchKeyDown={handleSearchKeyDown}
		/>
	);
}

function NoteListFooter(
	options: Pick<
		NoteListLayoutProps,
		| "multiSelect"
		| "isArchivedView"
		| "handleBulkOrganize"
		| "handleBulkArchive"
		| "handleBulkDeletePermanently"
		| "handleBulkUnarchive"
		| "locale"
		| "contextMenuNode"
		| "dialogNode"
	>,
) {
	const {
		multiSelect,
		isArchivedView,
		handleBulkOrganize,
		handleBulkArchive,
		handleBulkDeletePermanently,
		handleBulkUnarchive,
		locale,
		contextMenuNode,
		dialogNode,
	} = options;
	return (
		<>
			<MultiSelectBar
				multiSelect={multiSelect}
				isArchivedView={isArchivedView}
				handleBulkOrganize={handleBulkOrganize}
				handleBulkArchive={handleBulkArchive}
				handleBulkDeletePermanently={handleBulkDeletePermanently}
				handleBulkUnarchive={handleBulkUnarchive}
				locale={locale}
			/>
			{contextMenuNode}
			{dialogNode}
		</>
	);
}

export function NoteListLayout({
	noteListPanelRef,
	handleNoteListPanelBlurCapture,
	handleNoteListPanelFocusCapture,
	...contentProps
}: NoteListLayoutProps) {
	const layout = useCollectionLayout(contentProps);
	const { locale } = contentProps;
	useLayoutPanelOutsideClose({ rootRef: noteListPanelRef, ...layout.panel });
	return (
		<div
			ref={noteListPanelRef}
			className="flex flex-col select-none overflow-hidden border-r border-border bg-card text-foreground"
			style={{ height: "100%" }}
			onBlurCapture={handleNoteListPanelBlurCapture}
			onFocusCapture={handleNoteListPanelFocusCapture}
			data-collection-layout={layout.layout}
			data-kanban-panel={layout.panel.open ? "open" : "closed"}
		>
			<NoteListLayoutContents
				layout={layout}
				contentProps={contentProps}
				locale={locale}
			/>
			<NoteListFooter {...contentProps} />
			<LayoutEditorPanelClose
				open={layout.panel.open}
				resizable={layout.layout === "kanban" || layout.layout === "calendar"}
				locale={locale}
				onClose={layout.panel.close}
			/>
		</div>
	);
}

interface NoteListLayoutContentsProps {
	layout: CollectionLayoutState;
	contentProps: NoteListContentProps;
	locale: NoteListLayoutProps["locale"];
}

function CollectionContent({
	layout,
	contentProps,
	locale,
}: NoteListLayoutContentsProps) {
	const { onUpdateTypeSort } = contentProps;
	return (
		<CollectionLayoutBody
			layout={layout}
			listContent={<NoteListBody {...contentProps} />}
			entries={contentProps.visibleEntries}
			allEntries={contentProps.allEntries}
			locale={locale}
			typeEntryMap={contentProps.typeEntryMap}
			displayPropsOverride={contentProps.displayPropsOverride}
			selectedNotePath={contentProps.selectedNotePath}
			onOpen={contentProps.handleClickNote}
			onMove={
				onUpdateTypeSort &&
				((entry, property, value) =>
					onUpdateTypeSort(entry.path, property, value))
			}
			onCreate={contentProps.handleCreateNote}
		/>
	);
}

function NoteListLayoutContents({
	layout,
	contentProps,
	locale,
}: NoteListLayoutContentsProps) {
	const [calendarHeaderSlot, setCalendarHeaderSlot] =
		useState<HTMLDivElement | null>(null);
	const calendarHeader = layout.layout === "calendar" && (
		<div ref={setCalendarHeaderSlot} className="calendar-header-slot" />
	);
	const hasBottomCreate =
		layout.layout === "list" && contentProps.showFilterPills;
	return (
		<CalendarHeaderSlot.Provider value={calendarHeaderSlot}>
			<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
				<NoteListLayoutHeader
					{...contentProps}
					hasBottomCreate={hasBottomCreate}
					propertyPicker={layoutPropertyPicker(
						layout,
						contentProps.propertyPicker,
						locale,
					)}
					leadingActions={calendarHeader}
					layoutControls={
						<LayoutHeaderControls
							layout={layout}
							locale={locale}
							typeEntryMap={contentProps.typeEntryMap}
						/>
					}
				/>
				<CollectionContent
					layout={layout}
					contentProps={contentProps}
					locale={locale}
				/>
			</div>
		</CalendarHeaderSlot.Provider>
	);
}
