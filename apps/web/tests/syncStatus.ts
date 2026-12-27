import type { Locator, Page } from "@playwright/test";

/** The sync state as a screen reader gets it: the one place that is there on every device, whatever is open. */
export function syncStatus(page: Page): Locator {
	return page.getByTestId("sync-status");
}

/**
 * The sync pill on screen: at the bottom of the sidebar, in the window's corner without a
 * sidebar, or in a phone's top bar. The last two only come up when something is wrong.
 */
export function syncPill(page: Page): Locator {
	return page
		.getByTestId("status-sync-pill")
		.or(page.getByTestId("phone-sync-status"))
		.filter({ visible: true });
}
