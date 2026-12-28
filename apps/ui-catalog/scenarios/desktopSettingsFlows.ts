import type { ScenarioDefinition } from "./schema.ts";

const DESKTOP_THEMES = ["light", "dark"] as const;
const DESKTOP_ONLY = ["desktop"] as const;

/** Flow 7 of the desktop catalog: Settings screens and the permanent delete confirmation. */
export const DESKTOP_SETTINGS_SCENARIOS: readonly ScenarioDefinition[] = [
	{
		key: "desktop.settings.appearance",
		step: "7.1",
		title: "Settings: Appearance & theme",
		platform: "desktop",
		flowId: "desktop-settings",
		source: "desktop-app",
		role: "Local vault owner",
		summary:
			"Installation settings displaying theme mode (System/Light/Dark), zoom, typography, and desktop-only sections.",
		notes:
			"Includes Git, MCP, CLI AI agents, and update channel controls hidden on Tolaria Web.",
		viewports: DESKTOP_ONLY,
		themes: DESKTOP_THEMES,
		componentHints: ["src/components/SettingsPanel.tsx"],
	},
	{
		key: "desktop.settings.git",
		step: "7.2",
		title: "Settings: Git & synchronization",
		platform: "desktop",
		flowId: "desktop-settings",
		source: "desktop-app",
		role: "Local vault owner",
		summary:
			"Scrolled settings view showing Git visibility, AutoGit interval, repository root, and remote sync options.",
		viewports: DESKTOP_ONLY,
		themes: DESKTOP_THEMES,
		componentHints: ["src/components/GitSettingsSection.tsx"],
	},
	{
		key: "desktop.settings.export",
		step: "7.3",
		title: "Settings: Export folder",
		platform: "desktop",
		flowId: "desktop-settings",
		source: "desktop-app",
		role: "Local vault owner",
		summary:
			"Export section with the folder where Word and Textbundle exports are saved: Downloads until the user changes it.",
		viewports: DESKTOP_ONLY,
		themes: DESKTOP_THEMES,
		componentHints: ["src/components/ExportFolderSettings.tsx"],
	},
	{
		key: "desktop.delete.confirm",
		step: "7.4",
		title: "Permanent delete confirmation",
		platform: "desktop",
		flowId: "desktop-settings",
		source: "desktop-app",
		role: "Local vault owner",
		summary:
			"Destructive confirmation modal before permanently removing a note from disk (ADR 0045).",
		viewports: DESKTOP_ONLY,
		themes: DESKTOP_THEMES,
		componentHints: ["src/components/ConfirmDeleteDialog.tsx"],
	},
];
