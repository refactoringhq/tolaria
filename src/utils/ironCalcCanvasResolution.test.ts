import { describe, expect, it } from "vitest";
import { patchIronCalcCanvasResolution } from "./ironCalcCanvasResolution";

const IRONCALC_MODULE = "/node_modules/@ironcalc/workbook/dist/ironcalc.js";
const IRONCALC_RENDERER_SOURCE = "const rn = window.devicePixelRatio || 1";

describe("patchIronCalcCanvasResolution", () => {
	it("uses a higher backing resolution for Linux sheet canvases", () => {
		expect(
			patchIronCalcCanvasResolution({
				code: IRONCALC_RENDERER_SOURCE,
				moduleId: IRONCALC_MODULE,
			}),
		).toBe(
			"const rn = /Linux/.test(window.navigator.platform) ? Math.max(window.devicePixelRatio || 1, 1.5) : window.devicePixelRatio || 1",
		);
	});

	it("leaves other modules untouched", () => {
		expect(
			patchIronCalcCanvasResolution({
				code: IRONCALC_RENDERER_SOURCE,
				moduleId: "/src/main.tsx",
			}),
		).toBeNull();
	});
});
