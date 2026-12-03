import { useMemo, useState } from "react";
import { FlatList, ScrollView, useWindowDimensions, View } from "react-native";
import { mobileText } from "../../i18n/mobileText";
import type { MobileLayoutProbe } from "../../qa/mobileLayoutProbe";
import { useMobileStyles, useMobileTheme } from "../../ui/theme/useMobileTheme";
import {
	type MobileKanbanPresentation,
	mobileKanbanColumnIndex,
	mobileKanbanColumns,
	mobileKanbanColumnWidth,
} from "../../workspace/mobileKanbanModel";
import type {
	MobileNote,
	MobilePropertyDisplayMode,
	MobileTypeDefinitions,
} from "../../workspace/mobileWorkspaceModel";
import { Text } from "../ui/text";
import { createKanbanStyles } from "./MobileKanbanBoard.styles";
import { MobileNoteListRow } from "./MobileNoteListItems";

export type MobileKanbanBoardProps = {
	displayPropertyKeys: string[];
	layoutProbe: MobileLayoutProbe;
	notes: MobileNote[];
	onSelectNote: (noteId: string) => void;
	presentation: MobileKanbanPresentation;
	propertyDisplayModes?: Record<string, MobilePropertyDisplayMode> | null;
	selectedNoteId: string | null;
	typeDefinitions?: MobileTypeDefinitions;
};

export function MobileKanbanBoard(props: MobileKanbanBoardProps) {
	const { width: screenWidth } = useWindowDimensions();
	const { metrics } = useMobileTheme();
	const styles = useMobileStyles(createKanbanStyles);
	const [boardWidth, setBoardWidth] = useState(screenWidth);
	const [activeColumn, setActiveColumn] = useState(0);
	const columns = useMemo(
		() => mobileKanbanColumns(props.notes, props.presentation),
		[props.notes, props.presentation],
	);
	const tablet = screenWidth >= 768;
	const spacing = metrics.space.sm;
	const columnWidth = mobileKanbanColumnWidth(boardWidth, spacing, tablet);
	const displayPropertyKeys = props.presentation.properties?.length
		? props.presentation.properties
		: props.displayPropertyKeys;

	return (
		<View
			onLayout={({ nativeEvent }) => setBoardWidth(nativeEvent.layout.width)}
			style={styles.board}
			testID="mobile-kanban-board"
		>
			{!tablet && columns.length > 1 ? (
				<Text style={styles.position} testID="mobile-kanban-position">
					{`${activeColumn + 1} / ${columns.length}`}
				</Text>
			) : null}
			<ScrollView
				horizontal
				contentContainerStyle={tablet ? styles.tabletTrack : styles.phoneTrack}
				decelerationRate="fast"
				showsHorizontalScrollIndicator={false}
				scrollEventThrottle={16}
				snapToAlignment="start"
				snapToInterval={tablet ? undefined : columnWidth}
				onScroll={({ nativeEvent }) =>
					updateActiveColumn({
						tablet,
						boardWidth,
						columnCount: columns.length,
						contentOffsetX: nativeEvent.contentOffset.x,
						setActiveColumn,
					})
				}
				onMomentumScrollEnd={({ nativeEvent }) =>
					updateActiveColumn({
						tablet,
						boardWidth,
						columnCount: columns.length,
						contentOffsetX: nativeEvent.contentOffset.x,
						setActiveColumn,
					})
				}
			>
				{columns.map((column, index) => (
					<MobileKanbanColumn
						key={column.value || "__no-value"}
						collapsed={
							props.presentation.collapsedColumns?.includes(column.value) ??
							false
						}
						column={column}
						columnIndex={index}
						columnWidth={columnWidth}
						displayPropertyKeys={displayPropertyKeys}
						layoutProbe={props.layoutProbe}
						onSelectNote={props.onSelectNote}
						propertyDisplayModes={props.propertyDisplayModes}
						selectedNoteId={props.selectedNoteId}
						styles={styles}
						typeDefinitions={props.typeDefinitions}
					/>
				))}
			</ScrollView>
		</View>
	);
}

function updateActiveColumn({
	tablet,
	boardWidth,
	columnCount,
	contentOffsetX,
	setActiveColumn,
}: {
	tablet: boolean;
	boardWidth: number;
	columnCount: number;
	contentOffsetX: number;
	setActiveColumn: (column: number) => void;
}) {
	if (!tablet && boardWidth > 0)
		setActiveColumn(
			mobileKanbanColumnIndex(contentOffsetX, boardWidth, columnCount),
		);
}

function MobileKanbanColumn(props: {
	collapsed: boolean;
	column: { notes: MobileNote[]; value: string };
	columnIndex: number;
	columnWidth: number;
	displayPropertyKeys: string[];
	layoutProbe: MobileLayoutProbe;
	onSelectNote: (noteId: string) => void;
	propertyDisplayModes?: Record<string, MobilePropertyDisplayMode> | null;
	selectedNoteId: string | null;
	styles: ReturnType<typeof createKanbanStyles>;
	typeDefinitions?: MobileTypeDefinitions;
}) {
	const title = props.column.value || mobileText("layout.noValue");
	return (
		<View
			accessibilityLabel={`${title}, ${props.column.notes.length}`}
			key={props.column.value || "__no-value"}
			style={[props.styles.column, { width: props.columnWidth }]}
			testID={`mobile-kanban-column-${props.columnIndex}`}
		>
			<View style={props.styles.heading}>
				<Text numberOfLines={1} style={props.styles.title}>
					{title}
				</Text>
				<Text style={props.styles.count}>{props.column.notes.length}</Text>
			</View>
			{props.collapsed ? null : (
				<FlatList
					data={props.column.notes}
					initialNumToRender={12}
					keyExtractor={(note) => note.id}
					maxToRenderPerBatch={12}
					showsVerticalScrollIndicator={false}
					windowSize={5}
					renderItem={({ item: note }) => (
						<MobileNoteListRow
							activeNoteId={props.selectedNoteId}
							displayPropertyKeys={props.displayPropertyKeys}
							layoutProbe={props.layoutProbe}
							note={note}
							propertyDisplayModes={props.propertyDisplayModes}
							typeDefinitions={props.typeDefinitions}
							onSelectNote={props.onSelectNote}
						/>
					)}
				/>
			)}
		</View>
	);
}
