import { type ReactElement, useMemo } from "react";
import { FlatList, type RefreshControlProps, View } from "react-native";
import type { MobileLayoutProbe } from "../../qa/mobileLayoutProbe";
import { useMobileStyles } from "../../ui/theme/useMobileTheme";
import type { MobileKanbanPresentation } from "../../workspace/mobileKanbanModel";
import type { MobileNeighborhood } from "../../workspace/mobileNeighborhood";
import type {
	MobileNote,
	MobilePropertyDisplayMode,
	MobileTypeDefinitions,
} from "../../workspace/mobileWorkspaceModel";
import { MobileKanbanBoard } from "./MobileKanbanBoard";
import {
	MobileNoteListRow,
	MobileRelationshipGroupHeader,
	NoteListEmptyState,
} from "./MobileNoteListItems";
import { createThemeStyles } from "./MobileNoteListPanel.styles";
import type { MobileNoteRowActions } from "./MobileSwipeableNoteRow";
import {
	type MobileNeighborhoodRow,
	mobileNeighborhoodRows,
} from "./mobileNoteListRows";
import type { useMobileNoteListBulkSelection } from "./useMobileNoteListSelection";

export type MobileNoteListScrollContentProps = {
	rowActions?: MobileNoteRowActions;
	activeNoteId: string | null;
	kanbanPresentation?: MobileKanbanPresentation | null;
	bulkSelection: ReturnType<typeof useMobileNoteListBulkSelection>;
	displayPropertyKeys: string[];
	emptyVault: boolean;
	layoutProbe: MobileLayoutProbe;
	neighborhood: MobileNeighborhood | null;
	notes: MobileNote[];
	onOpenVault?: () => void;
	onSelectNote: (noteId: string) => void;
	propertyDisplayModes?: Record<string, MobilePropertyDisplayMode> | null;
	searchQuery?: string;
	scrollsToTop: boolean;
	refreshControl?: ReactElement<RefreshControlProps>;
	selectedNoteId: string | null;
	typeDefinitions?: MobileTypeDefinitions;
};

export function MobileNoteListScrollContent(
	props: MobileNoteListScrollContentProps,
) {
	if (props.neighborhood) {
		return (
			<NeighborhoodNoteList {...props} neighborhood={props.neighborhood} />
		);
	}
	if (props.kanbanPresentation) {
		return (
			<MobileKanbanBoard
				displayPropertyKeys={props.displayPropertyKeys}
				layoutProbe={props.layoutProbe}
				notes={props.notes}
				onSelectNote={props.bulkSelection.pressNote}
				presentation={props.kanbanPresentation}
				propertyDisplayModes={props.propertyDisplayModes}
				selectedNoteId={props.selectedNoteId}
				typeDefinitions={props.typeDefinitions}
			/>
		);
	}

	return <StandardNoteList {...props} />;
}

function StandardNoteList(props: MobileNoteListScrollContentProps) {
	const { styles } = useMobileStyles(createThemeStyles);
	return (
		<FlatList
			{...props.layoutProbe("noteList.list")}
			contentContainerStyle={styles.listContent}
			data={props.notes}
			extraData={props.bulkSelection.rowExtraData(props.selectedNoteId)}
			initialNumToRender={16}
			ItemSeparatorComponent={NoteListSeparator}
			keyExtractor={(note) => note.id}
			ListEmptyComponent={
				<NoteListEmptyState
					emptyVault={props.emptyVault}
					searchQuery={props.searchQuery}
					onOpenVault={props.onOpenVault}
				/>
			}
			refreshControl={props.refreshControl}
			scrollsToTop={props.scrollsToTop}
			renderItem={({ item }) => standardNoteRow(props, item)}
			removeClippedSubviews
			showsVerticalScrollIndicator={false}
			windowSize={5}
		/>
	);
}

function standardNoteRow(
	props: MobileNoteListScrollContentProps,
	note: MobileNote,
) {
	return (
		<MobileNoteListRow
			{...{
				rowActions:
					props.bulkSelection.selectedNotes.length === 0
						? props.rowActions
						: undefined,
				activeNoteId: props.activeNoteId,
				displayPropertyKeys: props.displayPropertyKeys,
				layoutProbe: props.layoutProbe,
				multiSelected: props.bulkSelection.selectedNoteIds.has(note.id),
				note,
				onBeginSelection: props.bulkSelection.beginSelection,
				propertyDisplayModes: props.propertyDisplayModes,
				typeDefinitions: props.typeDefinitions,
				onSelectNote: props.bulkSelection.pressNote,
			}}
		/>
	);
}

function NeighborhoodNoteList(
	props: MobileNoteListScrollContentProps & {
		neighborhood: MobileNeighborhood;
	},
) {
	const { styles } = useMobileStyles(createThemeStyles);
	const rows = useMemo(
		() => mobileNeighborhoodRows(props.neighborhood),
		[props.neighborhood],
	);
	return (
		<FlatList
			contentContainerStyle={styles.listContent}
			data={rows}
			extraData={props.activeNoteId}
			initialNumToRender={18}
			ItemSeparatorComponent={NoteListSeparator}
			keyExtractor={(row) => row.id}
			refreshControl={props.refreshControl}
			scrollsToTop={props.scrollsToTop}
			renderItem={({ item }) => neighborhoodRow(props, item)}
			removeClippedSubviews
			showsVerticalScrollIndicator={false}
			windowSize={5}
		/>
	);
}

function NoteListSeparator() {
	const { styles } = useMobileStyles(createThemeStyles);
	return <View style={styles.listSeparator} />;
}

function neighborhoodRow(
	props: MobileNoteListScrollContentProps,
	item: MobileNeighborhoodRow,
) {
	if (item.kind === "header")
		return <MobileRelationshipGroupHeader group={item.group} />;
	return (
		<MobileNoteListRow
			{...{
				rowActions: props.rowActions,
				activeNoteId: props.activeNoteId,
				displayPropertyKeys: props.displayPropertyKeys,
				forceSelected: item.kind === "source",
				layoutProbe: props.layoutProbe,
				note: item.note,
				propertyDisplayModes: props.propertyDisplayModes,
				typeDefinitions: props.typeDefinitions,
				onSelectNote: props.onSelectNote,
			}}
		/>
	);
}
