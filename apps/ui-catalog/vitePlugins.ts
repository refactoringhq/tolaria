import type { Plugin } from "vite";
import { patchIronCalcCanvasResolution } from "../../src/utils/ironCalcCanvasResolution.ts";

const PHOSPHOR_ROOT_GLOB =
	"/node_modules/@phosphor-icons/react/dist/csr/";
const PHOSPHOR_REL_GLOB =
	"../../node_modules/@phosphor-icons/react/dist/csr/";

export function catalogVitePlugins(): Plugin[] {
	return [
		{
			name: "ironcalc-linux-canvas-resolution",
			enforce: "pre",
			transform(code, id) {
				return patchIronCalcCanvasResolution({ code, moduleId: id });
			},
		},
		{
			name: "tolaria-catalog-phosphor-glob",
			enforce: "pre",
			transform(code, id) {
				if (!id.endsWith("src/utils/iconRegistry.ts")) return null;
				if (!code.includes(PHOSPHOR_ROOT_GLOB)) return null;
				return code.replaceAll(PHOSPHOR_ROOT_GLOB, PHOSPHOR_REL_GLOB);
			},
		},
	];
}
