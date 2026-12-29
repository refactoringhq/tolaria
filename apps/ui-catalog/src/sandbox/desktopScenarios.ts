import { createElement } from "react";
import {
	CommandPaletteHarness,
	CommitDialogHarness,
	CreateNoteHarness,
	CreateTypeHarness,
	CreateViewHarness,
	DesktopConfirmDeleteHarness,
	DesktopSettingsHarness,
	GitChangesHarness,
	GitPulseHarness,
	McpSetupHarness,
	QuickOpenHarness,
} from "./desktopHarnesses.tsx";
import type { SandboxStorySpec } from "./scenarioTypes.ts";

export const DESKTOP_COMPONENT_SCENARIOS: Readonly<
	Record<string, SandboxStorySpec>
> = {
	"desktop.commands.quick-open": {
		id: "desktop.commands.quick-open",
		controls: [],
		render: () => createElement(QuickOpenHarness),
	},
	"desktop.commands.palette": {
		id: "desktop.commands.palette",
		controls: [],
		render: () => createElement(CommandPaletteHarness),
	},
	"desktop.commands.create-note": {
		id: "desktop.commands.create-note",
		controls: [
			{
				id: "defaultType",
				label: "Default type",
				type: "select",
				defaultValue: "Project",
				options: [
					{ value: "Note", label: "Note" },
					{ value: "Project", label: "Project" },
					{ value: "Person", label: "Person" },
					{ value: "Procedure", label: "Procedure" },
				],
			},
		],
		render: (controls) => createElement(CreateNoteHarness, { controls }),
	},
	"desktop.commands.create-type": {
		id: "desktop.commands.create-type",
		controls: [],
		render: () => createElement(CreateTypeHarness),
	},
	"desktop.commands.create-view": {
		id: "desktop.commands.create-view",
		controls: [],
		render: () => createElement(CreateViewHarness),
	},
	"desktop.git.changes": {
		id: "desktop.git.changes",
		controls: [],
		render: () => createElement(GitChangesHarness),
	},
	"desktop.git.pulse": {
		id: "desktop.git.pulse",
		controls: [],
		render: () => createElement(GitPulseHarness),
	},
	"desktop.git.commit": {
		id: "desktop.git.commit",
		controls: [
			{
				id: "commitMode",
				label: "Commit mode",
				type: "select",
				defaultValue: "push",
				options: [
					{ value: "push", label: "Commit & Push" },
					{ value: "local", label: "Local only" },
				],
			},
			{
				id: "modifiedCount",
				label: "Changed files",
				type: "number",
				defaultValue: 3,
				min: 0,
				max: 25,
			},
			{
				id: "showWarning",
				label: "Local author warning",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(CommitDialogHarness, { controls }),
	},
	"desktop.ai.mcp-setup": {
		id: "desktop.ai.mcp-setup",
		controls: [
			{
				id: "installed",
				label: "Already connected",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(McpSetupHarness, { controls }),
	},
	"desktop.settings.appearance": {
		id: "desktop.settings.appearance",
		controls: [],
		render: () => createElement(DesktopSettingsHarness, { section: null }),
	},
	"desktop.settings.git": {
		id: "desktop.settings.git",
		controls: [],
		render: () => createElement(DesktopSettingsHarness, { section: "git" }),
	},
	"desktop.settings.export": {
		id: "desktop.settings.export",
		controls: [],
		render: () => createElement(DesktopSettingsHarness, { section: "export" }),
	},
	"desktop.delete.confirm": {
		id: "desktop.delete.confirm",
		controls: [
			{
				id: "noteTitle",
				label: "Note title",
				type: "text",
				defaultValue: "Build Tolaria App",
			},
		],
		render: (controls) =>
			createElement(DesktopConfirmDeleteHarness, { controls }),
	},
};
