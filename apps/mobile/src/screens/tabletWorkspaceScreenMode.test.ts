import { describe, expect, it } from "vitest";
import { desktopPanelParity } from "../ui/desktopParity";
import { mobileInspectorWidth } from "../ui/mobileMetrics";
import {
	isNativeTabletPlatform,
	tabletLeftChromeMinWidth,
	tabletReadableEditorMinWidth,
	tabletScreenModeForWindow,
} from "./tabletWorkspaceScreenMode";

const allPanelsMinWidth =
	desktopPanelParity.sidebarWidth +
	desktopPanelParity.noteListWidth +
	mobileInspectorWidth +
	tabletReadableEditorMinWidth;

type ScreenMode = ReturnType<typeof tabletScreenModeForWindow>;
type ScreenModeInput = Parameters<typeof tabletScreenModeForWindow>[0];

const defaultScreenMode: ScreenMode = {
	compactTablet: false,
	defaultPropertiesVisible: false,
	defaultSidebarVisible: true,
	exclusiveSidePanels: false,
	propertiesReplaceSidebar: false,
};

function screenMode(width: number, overrides: Partial<ScreenModeInput> = {}) {
	return tabletScreenModeForWindow({
		height: 768,
		nativeTablet: true,
		screenHeight: 768,
		screenWidth: width,
		width,
		...overrides,
	});
}

function expectedMode(overrides: Partial<ScreenMode> = {}) {
	return { ...defaultScreenMode, ...overrides };
}

describe("tabletScreenModeForWindow", () => {
	it("defaults a standard iPad window to note list and readable editor", () => {
		expect(screenMode(1024)).toEqual(
			expectedMode({
				defaultSidebarVisible: false,
				exclusiveSidePanels: true,
				propertiesReplaceSidebar: true,
			}),
		);
	});

	it("keeps the properties panel closed when an iPad fits only the persistent left chrome", () => {
		expect(screenMode(allPanelsMinWidth - 1)).toEqual(
			expectedMode({
				propertiesReplaceSidebar: true,
			}),
		);
	});

	it("opens the sidebar as soon as the editor remains readable", () => {
		expect(screenMode(tabletLeftChromeMinWidth)).toEqual(
			expectedMode({
				exclusiveSidePanels: true,
				propertiesReplaceSidebar: true,
			}),
		);
	});

	it("opens Properties when the current iPad window fits every desktop panel", () => {
		expect(screenMode(allPanelsMinWidth)).toEqual(
			expectedMode({
				defaultPropertiesVisible: true,
			}),
		);
	});

	it("can force all desktop panels for native layout QA routes", () => {
		expect(
			screenMode(allPanelsMinWidth - 1, { forceDesktopPanels: true }),
		).toEqual(
			expectedMode({
				defaultPropertiesVisible: true,
			}),
		);
	});

	it("keeps existing non-iPad compact tablet behavior", () => {
		expect(
			screenMode(900, {
				height: 1200,
				nativeTablet: false,
				screenHeight: 1200,
			}),
		).toEqual(
			expectedMode({
				compactTablet: true,
				defaultPropertiesVisible: true,
			}),
		);
	});
});

// Mirrors the opening stage in useTabletPanelGestures: properties may replace both left panes.
function openingEditorWidth(mode: ScreenMode, width: number) {
	const propertiesOnly =
		mode.defaultPropertiesVisible && mode.propertiesReplaceSidebar;
	const sidebar =
		mode.defaultSidebarVisible && !mode.compactTablet && !propertiesOnly
			? desktopPanelParity.sidebarWidth
			: 0;
	const noteList = propertiesOnly ? 0 : desktopPanelParity.noteListWidth;
	const properties = mode.defaultPropertiesVisible ? mobileInspectorWidth : 0;
	return width - sidebar - noteList - properties;
}

describe("native Android tablets (TOL-559)", () => {
	const galaxyTab = { short: 800, long: 1280 };

	function androidTabletMode(width: number, height: number) {
		return tabletScreenModeForWindow({
			height,
			nativeTablet: isNativeTabletPlatform("android", false),
			screenHeight: height,
			screenWidth: width,
			width,
		});
	}

	it("opens portrait with a readable editor instead of squeezing it between panels", () => {
		const { short, long } = galaxyTab;
		const mode = androidTabletMode(short, long);
		expect(openingEditorWidth(mode, short)).toBeGreaterThanOrEqual(
			desktopPanelParity.noteListWidth,
		);
		expect(mode.compactTablet).toBe(false);
	});

	it("opens landscape with a readable editor", () => {
		const { short, long } = galaxyTab;
		const mode = androidTabletMode(long, short);
		expect(openingEditorWidth(mode, long)).toBeGreaterThanOrEqual(
			tabletReadableEditorMinWidth,
		);
	});

	it("uses the same panel layout as an iPad of the same width", () => {
		for (const [width, height] of [
			[800, 1280],
			[1280, 800],
			[600, 960],
		]) {
			expect(androidTabletMode(width, height)).toEqual(
				screenMode(width, { height, screenHeight: height }),
			);
		}
	});

	it("keeps browser previews and iPhones off the native tablet layout", () => {
		expect(isNativeTabletPlatform("web", false)).toBe(false);
		expect(isNativeTabletPlatform("ios", false)).toBe(false);
		expect(isNativeTabletPlatform("ios", true)).toBe(true);
	});
});
