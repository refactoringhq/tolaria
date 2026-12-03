import { StyleSheet } from "react-native";
import type { MobileMetrics } from "../../ui/mobileMetrics";
import type { MobileColors } from "../../ui/theme/mobilePalette";
import { mobileRadius } from "../../ui/tokens";

export function createKanbanStyles(
	colors: MobileColors,
	metrics: MobileMetrics,
) {
	return StyleSheet.create({
		...boardStyles(metrics),
		...columnStyles(colors, metrics),
	});
}

function boardStyles(metrics: MobileMetrics) {
	return {
		board: { flex: 1, minHeight: 0 },
		phoneTrack: { flexGrow: 1 },
		tabletTrack: {
			flexGrow: 1,
			gap: metrics.space.sm,
			paddingHorizontal: metrics.space.sm,
			paddingVertical: metrics.space.sm,
		},
	};
}

function columnStyles(colors: MobileColors, metrics: MobileMetrics) {
	return {
		column: {
			backgroundColor: colors.control,
			borderColor: colors.border,
			borderRadius: mobileRadius.md,
			borderWidth: StyleSheet.hairlineWidth,
			flexGrow: 0,
			flexShrink: 0,
			minHeight: 0,
			overflow: "hidden" as const,
		},
		heading: {
			alignItems: "center" as const,
			borderBottomColor: colors.border,
			borderBottomWidth: StyleSheet.hairlineWidth,
			flexDirection: "row" as const,
			justifyContent: "space-between" as const,
			minHeight: metrics.size(44),
			paddingHorizontal: metrics.space.md,
		},
		title: {
			color: colors.text,
			flex: 1,
			fontSize: metrics.type.body,
			fontWeight: "600" as const,
		},
		count: {
			color: colors.textMuted,
			fontSize: metrics.type.caption,
			marginStart: metrics.space.sm,
		},
		position: {
			color: colors.textMuted,
			fontSize: metrics.type.caption,
			paddingHorizontal: metrics.space.md,
			paddingTop: metrics.space.xs,
		},
	};
}
