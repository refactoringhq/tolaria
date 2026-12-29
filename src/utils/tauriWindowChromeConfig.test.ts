import sharedConfig from "../../src-tauri/tauri.conf.json";
import linuxConfig from "../../src-tauri/tauri.linux.conf.json";
import windowsConfig from "../../src-tauri/tauri.windows.conf.json";

type TauriWindowConfig = { app: { windows: Record<string, unknown>[] } };

function mainWindow(config: TauriWindowConfig): Record<string, unknown> {
	return config.app.windows[0];
}

describe("Tauri window chrome configuration", () => {
	it.each([
		["windows", windowsConfig],
		["linux", linuxConfig],
	])(
		"creates the %s main window without native decorations so no title bar strip covers the app (TOL-672)",
		(_platform, platformConfig) => {
			expect(platformConfig.app.windows).toHaveLength(1);
			expect(mainWindow(platformConfig)).toEqual({
				...mainWindow(sharedConfig),
				decorations: false,
			});
		},
	);

	it("keeps native decorations on the shared window so macOS keeps its overlay title bar", () => {
		expect(mainWindow(sharedConfig)).not.toHaveProperty("decorations");
	});
});
