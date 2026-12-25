export interface IronCalcCanvasModuleSource {
	code: string;
	moduleId: string;
}

const IRONCALC_RENDERER_MODULE_SUFFIX = "/@ironcalc/workbook/dist/ironcalc.js";
const IRONCALC_DEVICE_PIXEL_RATIO = "rn = window.devicePixelRatio || 1";
const LINUX_HIGH_RESOLUTION_DEVICE_PIXEL_RATIO =
	"rn = /Linux/.test(window.navigator.platform) ? Math.max(window.devicePixelRatio || 1, 1.5) : window.devicePixelRatio || 1";

export function patchIronCalcCanvasResolution({
	code,
	moduleId,
}: IronCalcCanvasModuleSource): string | null {
	const cleanModuleId = moduleId.split("?")[0];
	if (!cleanModuleId.endsWith(IRONCALC_RENDERER_MODULE_SUFFIX)) return null;
	if (!code.includes(IRONCALC_DEVICE_PIXEL_RATIO)) {
		throw new Error(
			"IronCalc's canvas scale expression changed; update the Linux resolution patch",
		);
	}

	return code.replace(
		IRONCALC_DEVICE_PIXEL_RATIO,
		LINUX_HIGH_RESOLUTION_DEVICE_PIXEL_RATIO,
	);
}
