import { StyleSheet } from "react-native";
import type { MobileMetrics } from "../../ui/mobileMetrics";
import type { MobileColors } from "../../ui/theme/mobilePalette";
import { mobileRadius } from "../../ui/tokens";
import { mobileNoteListCreateChrome } from "./MobileNoteListPanelChrome";
import { mobilePaneFooterFrame } from "./mobilePaneFooterLayout";

export function createActionStyles(
	mobileColors: MobileColors,
	metrics: MobileMetrics,
) {
	const diameter = metrics.size(mobileNoteListCreateChrome.diameter);
	const inset = metrics.size(mobileNoteListCreateChrome.inset);
	const styles = StyleSheet.create({
		createAction: {
			position: "absolute",
			right: inset,
			bottom: inset,
			width: diameter,
			height: diameter,
			borderRadius: diameter / 2,
			backgroundColor: mobileColors.primary,
			alignItems: "center",
			justifyContent: "center",
			padding: 0,
		},
	});
	return {
		mobileColors,
		styles,
		createIconSize: metrics.size(mobileNoteListCreateChrome.iconSize),
	};
}

export function createThemeStyles(
	mobileColors: MobileColors,
	metrics: MobileMetrics,
) {
	const styles = {
		...createContentStyles(mobileColors, metrics),
		...createFilterStyles(mobileColors, metrics),
		...createListStyles(mobileColors, metrics),
		...createListSeparatorStyles(mobileColors),
	};
	return { mobileColors, styles };
}

function createContentStyles(
	mobileColors: MobileColors,
	metrics: MobileMetrics,
) {
	const { space: mobileSpace, type: mobileType } = metrics;
	return StyleSheet.create({
		chipRow: {
			alignItems: "center",
			flexDirection: "row",
			flexWrap: "wrap",
			gap: mobileSpace.xs,
		},
		emptyState: {
			flex: 1,
			alignItems: "center",
			justifyContent: "center",
			padding: mobileSpace.xl,
		},
		emptyAction: {
			marginTop: mobileSpace.lg,
		},
		emptyText: {
			marginTop: mobileSpace.sm,
			color: mobileColors.textMuted,
			fontSize: mobileType.body,
			textAlign: "center",
		},
		emptyTitle: {
			color: mobileColors.text,
			fontSize: mobileType.title,
			fontWeight: "600",
			textAlign: "center",
		},
	});
}

function createFilterStyles(
	mobileColors: MobileColors,
	metrics: MobileMetrics,
) {
	const { space: mobileSpace, type: mobileType } = metrics;
	return StyleSheet.create({
		filterBar: {
			...mobilePaneFooterFrame(),
			flexDirection: "row",
			justifyContent: "center",
			gap: mobileSpace.sm,
			borderTopColor: mobileColors.border,
			borderTopWidth: StyleSheet.hairlineWidth,
			paddingHorizontal: mobileSpace.lg,
		},
		filterPill: {
			alignItems: "center",
			flexDirection: "row",
			gap: metrics.size(6),
			minHeight: 44,
			borderRadius: mobileRadius.pill,
			paddingHorizontal: metrics.size(10),
			paddingVertical: metrics.size(4),
		},
		filterPillSelected: {
			backgroundColor: mobileColors.control,
		},
		filterPillText: {
			color: mobileColors.textMuted,
			fontSize: mobileType.caption,
			fontWeight: "500",
		},
		filterPillTextSelected: {
			color: mobileColors.text,
		},
		filterPillCount: {
			color: mobileColors.textFaint,
			fontSize: mobileType.micro,
			fontVariant: ["tabular-nums"],
		},
		filterPillCountSelected: {
			color: mobileColors.textMuted,
		},
	});
}

function createListSeparatorStyles(mobileColors: MobileColors) {
	return StyleSheet.create({
		listSeparator: {
			backgroundColor: mobileColors.border,
			height: StyleSheet.hairlineWidth,
		},
	});
}

function createListStyles(mobileColors: MobileColors, metrics: MobileMetrics) {
	const { space: mobileSpace, type: mobileType } = metrics;
	return StyleSheet.create({
		...createListContentStyles(metrics),
		groupCount: {
			color: mobileColors.textMuted,
			fontSize: mobileType.micro,
			fontWeight: "400",
			fontVariant: ["tabular-nums"],
		},
		groupHeader: {
			minHeight: 32,
			alignItems: "center",
			flexDirection: "row",
			justifyContent: "space-between",
			backgroundColor: mobileColors.graySoft,
			paddingHorizontal: mobileSpace.lg,
		},
		groupLabel: {
			color: mobileColors.textMuted,
			fontSize: mobileType.micro,
			fontWeight: "500",
			textTransform: "uppercase",
		},
		listBody: {
			flex: 1,
			minHeight: 0,
		},
		searchPill: {
			minHeight: 36,
			alignItems: "center",
			flexDirection: "row",
			gap: mobileSpace.sm,
			borderBottomColor: mobileColors.border,
			borderBottomWidth: StyleSheet.hairlineWidth,
			paddingHorizontal: mobileSpace.lg,
		},
		searchText: {
			flex: 1,
			color: mobileColors.text,
			fontSize: mobileType.body,
			fontWeight: "500",
		},
		toolbarTitleBlock: { minWidth: 0 },
	});
}

function createListContentStyles(metrics: MobileMetrics) {
	return {
		listContent: {
			paddingHorizontal: 0,
			paddingTop: 0,
			paddingBottom: metrics.size(
				mobileNoteListCreateChrome.diameter +
					mobileNoteListCreateChrome.inset * 2,
			),
		},
	};
}
