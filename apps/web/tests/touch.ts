import {
	expect,
	type Locator,
	type Page,
	type TestInfo,
} from "@playwright/test";

/** What a finger does in the specs, and which layouts it drives. */

const PHONE_PROJECTS = ["iphone-15"];
const TABLET_PROJECTS = ["ipad", "ipad-landscape"];
/** Longer than the 500 ms the app waits for: a person holds at least this long. */
const HOLD_MS = 700;

export function isPhone(testInfo: TestInfo): boolean {
	return PHONE_PROJECTS.includes(testInfo.project.name);
}

export function isTablet(testInfo: TestInfo): boolean {
	return TABLET_PROJECTS.includes(testInfo.project.name);
}

export function isTouch(testInfo: TestInfo): boolean {
	return isPhone(testInfo) || isTablet(testInfo);
}

/**
 * A finger held still on `target` until `menu` opens: touch pointer events, as iOS and Android
 * send them. Like a person, it lifts only once the menu shows: a fixed hold could lift before a
 * busy page ran the app's long-press timer, so the menu never opened (main went red, TOL-481).
 * `along` says where on the target it rests, from its left edge (0) to its right one (1).
 */
export async function longPress(
	page: Page,
	target: Locator,
	menu: Locator,
	along = 0.5,
): Promise<void> {
	const box = await target.boundingBox();
	if (!box) throw new Error("long-press target is not visible");
	const point = {
		clientX: box.x + box.width * along,
		clientY: box.y + box.height / 2,
	};
	const init = {
		...point,
		pointerType: "touch",
		pointerId: 7,
		isPrimary: true,
		bubbles: true,
		cancelable: true,
	};
	await target.dispatchEvent("pointerdown", init);
	await page.waitForTimeout(HOLD_MS);
	await expect(menu).toBeVisible();
	await target.dispatchEvent("pointerup", init);
	await target.dispatchEvent("click", {
		...point,
		bubbles: true,
		cancelable: true,
	});
}
