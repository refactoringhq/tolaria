import { shouldUseCustomWindowChrome } from "@/utils/platform";

/** Radix's modal scroll lock shifts the custom-chrome window, so menus and popovers lock scroll only under native chrome. */
export function allowsOverlayScrollLock(): boolean {
	return !shouldUseCustomWindowChrome();
}
