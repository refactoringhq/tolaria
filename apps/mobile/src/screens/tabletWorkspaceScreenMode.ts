import { desktopPanelParity } from "../ui/desktopParity";
import { mobileInspectorWidth } from "../ui/mobileMetrics";

export const tabletReadableEditorMinWidth = 520;

export const tabletLeftChromeMinWidth =
	desktopPanelParity.sidebarWidth +
	desktopPanelParity.noteListWidth +
	tabletReadableEditorMinWidth;

const tabletSidePanelSwapMinWidth =
	desktopPanelParity.noteListWidth +
	mobileInspectorWidth +
	tabletReadableEditorMinWidth;

const tabletAllPanelsMinWidth =
	desktopPanelParity.sidebarWidth +
	desktopPanelParity.noteListWidth +
	mobileInspectorWidth +
	tabletReadableEditorMinWidth;

/**
 * A native tablet sizes its panels to the window; browser previews keep the desktop panels.
 * Android only renders the tablet workspace on a tablet-sized screen (see mobileDeviceLayout).
 */
export function isNativeTabletPlatform(platform: string, isPad: boolean) {
	if (platform === "ios") return isPad;
	return platform === "android";
}

export function tabletScreenModeForWindow({
	forceDesktopPanels = false,
	height,
	nativeTablet,
	screenHeight,
	screenWidth,
	width,
}: {
	forceDesktopPanels?: boolean;
	height: number;
	nativeTablet: boolean;
	screenHeight: number;
	screenWidth: number;
	width: number;
}) {
	const adaptiveTablet = nativeTablet && !forceDesktopPanels;

	return {
		compactTablet: compactTabletForWindow({
			forceDesktopPanels,
			height,
			nativeTablet,
			screenHeight,
			screenWidth,
			width,
		}),
		...tabletPanelDefaults({
			adaptiveTablet,
			forceDesktopPanels,
			nativeTablet,
			width,
		}),
	};
}

function compactTabletForWindow({
	forceDesktopPanels,
	height,
	nativeTablet,
	screenHeight,
	screenWidth,
	width,
}: {
	forceDesktopPanels: boolean;
	height: number;
	nativeTablet: boolean;
	screenHeight: number;
	screenWidth: number;
	width: number;
}) {
	return (
		!forceDesktopPanels &&
		!nativeTablet &&
		width < 1080 &&
		width < height &&
		screenWidth < screenHeight
	);
}

function tabletPanelDefaults({
	adaptiveTablet,
	forceDesktopPanels,
	nativeTablet,
	width,
}: {
	adaptiveTablet: boolean;
	forceDesktopPanels: boolean;
	nativeTablet: boolean;
	width: number;
}) {
	return {
		defaultPropertiesVisible:
			forceDesktopPanels ||
			(nativeTablet ? width >= tabletAllPanelsMinWidth : true),
		defaultSidebarVisible: !adaptiveTablet || width >= tabletLeftChromeMinWidth,
		exclusiveSidePanels: adaptiveTablet && width < tabletSidePanelSwapMinWidth,
		propertiesReplaceSidebar: adaptiveTablet && width < tabletAllPanelsMinWidth,
	};
}
