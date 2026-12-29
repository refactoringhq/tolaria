import { existsSync, readFileSync } from "node:fs";

const TAURI_DIR = `${process.cwd()}/src-tauri`;

function readMainWindowConfig(fileName: string): Record<string, unknown> {
	const config = JSON.parse(readFileSync(`${TAURI_DIR}/${fileName}`, "utf8"));
	return config.app.windows[0];
}

describe("Tauri window chrome configuration", () => {
	it.each(["windows", "linux"])(
		"creates the %s main window without native decorations so no title bar strip covers the app (TOL-672)",
		(platform) => {
			const fileName = `tauri.${platform}.conf.json`;

			expect(existsSync(`${TAURI_DIR}/${fileName}`)).toBe(true);
			expect(readMainWindowConfig(fileName)).toEqual({
				...readMainWindowConfig("tauri.conf.json"),
				decorations: false,
			});
		},
	);

	it("keeps native decorations on the shared window so macOS keeps its overlay title bar", () => {
		expect(readMainWindowConfig("tauri.conf.json").decorations).toBeUndefined();
	});
});
