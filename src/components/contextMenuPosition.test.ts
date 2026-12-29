import { afterEach, describe, expect, it } from "vitest";
import { getContextMenuPositionStyle } from "./contextMenuPosition";

const ORIGINAL_SIZE = { width: window.innerWidth, height: window.innerHeight };

function setViewportSize({ width, height }: typeof ORIGINAL_SIZE): void {
	for (const [key, value] of [
		["innerWidth", width],
		["innerHeight", height],
	] as const) {
		Object.defineProperty(window, key, { value, configurable: true });
	}
}

describe("getContextMenuPositionStyle on a phone", () => {
	afterEach(() => setViewportSize(ORIGINAL_SIZE));

	it.each([
		{ x: 196, left: 196, translate: "min(0px, calc(189px - 100%))" },
		{ x: 300, right: 93, translate: "max(0px, calc(100% - 292px))" },
		{ x: 0, left: 8, translate: "min(0px, calc(377px - 100%))" },
		{ x: 393, right: 8, translate: "max(0px, calc(100% - 377px))" },
	])(
		"moves a menu wider than the room beside a finger at $x back onto the screen",
		({ x, ...expected }) => {
			setViewportSize({ width: 393, height: 852 });

			expect(getContextMenuPositionStyle({ x, y: 300 })).toMatchObject(
				expected,
			);
		},
	);
});
