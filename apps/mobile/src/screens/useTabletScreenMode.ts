import { Dimensions, Platform, useWindowDimensions } from "react-native";
import {
	isNativeTabletPlatform,
	tabletScreenModeForWindow,
} from "./tabletWorkspaceScreenMode";

export function useTabletScreenMode(forceDesktopPanels: boolean) {
	const { height, width } = useWindowDimensions();
	const screen = Dimensions.get("screen");
	const nativeTablet = isNativeTabletPlatform(
		Platform.OS,
		Platform.OS === "ios" && Platform.isPad,
	);

	return tabletScreenModeForWindow({
		forceDesktopPanels,
		height,
		nativeTablet,
		screenHeight: screen.height,
		screenWidth: screen.width,
		width,
	});
}
