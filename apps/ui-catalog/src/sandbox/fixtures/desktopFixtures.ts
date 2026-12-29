import type { VaultOption } from "@/components/status-bar/types";
import type { CommandAction } from "@/hooks/useCommandRegistry";
import type { Settings, VaultEntry } from "@/types";
import { emitSandboxEvent } from "../sandboxBridge.ts";

const NOW_SEC = Math.floor(Date.UTC(2026, 11, 28, 12, 0, 0) / 1000);

function makeEntry(
	overrides: Partial<VaultEntry> &
		Pick<VaultEntry, "path" | "filename" | "title">,
): VaultEntry {
	return {
		isA: "Note",
		aliases: [],
		belongsTo: [],
		relatedTo: [],
		status: "Active",
		archived: false,
		modifiedAt: NOW_SEC,
		createdAt: NOW_SEC - 86_400,
		fileSize: 640,
		snippet: "Demo note content for interactive inspection.",
		wordCount: 95,
		relationships: {},
		icon: null,
		color: null,
		order: null,
		sidebarLabel: null,
		template: null,
		sort: null,
		view: null,
		visible: true,
		organized: true,
		favorite: false,
		favoriteIndex: null,
		listPropertiesDisplay: [],
		outgoingLinks: [],
		properties: {},
		hasH1: true,
		fileKind: "markdown",
		...overrides,
	};
}

export function createDesktopVaultEntries(): VaultEntry[] {
	return [
		makeEntry({
			path: "projects/26q1-tolaria-app.md",
			filename: "26q1-tolaria-app.md",
			title: "Build Tolaria App",
			isA: "Project",
			favorite: true,
			snippet:
				"Shipping live interactive UI inspection, desktop export folder settings, and unified web chrome.",
		}),
		makeEntry({
			path: "notes/architecture-decisions.md",
			filename: "architecture-decisions.md",
			title: "Architecture Decisions Log",
			isA: "Note",
			snippet:
				"Key ADRs covering ADR 0313 panel altitudes, ADR 0344 web frame, and ADR 0345 UI catalog.",
		}),
		makeEntry({
			path: "people/clara-bianchi.md",
			filename: "clara-bianchi.md",
			title: "Clara Bianchi",
			isA: "Person",
			snippet: "Design systems lead reviewing Desktop and Web parity.",
		}),
		makeEntry({
			path: "procedures/release-checklist.md",
			filename: "release-checklist.md",
			title: "Release Verification Checklist",
			isA: "Procedure",
			snippet:
				"Run lint, build, coverage, render-health smoke, CodeScene, and Codacy gates before push.",
		}),
		makeEntry({
			path: "events/weekly-sync.md",
			filename: "weekly-sync.md",
			title: "Weekly Design Sync",
			isA: "Event",
			snippet:
				"Walk through interactive Flows and Component workbench states together.",
		}),
	];
}

export function createDesktopCommands(): CommandAction[] {
	const log = (id: string) => () => emitSandboxEvent("command", id);
	return [
		{
			id: "create-note",
			label: "Create New Note",
			group: "Navigation",
			shortcut: "⌘N",
			keywords: ["new", "note", "create"],
			enabled: true,
			execute: log("create-note"),
		},
		{
			id: "quick-open",
			label: "Quick Open Note",
			group: "Navigation",
			shortcut: "⌘O",
			keywords: ["open", "switch", "find"],
			enabled: true,
			execute: log("quick-open"),
		},
		{
			id: "toggle-raw",
			label: "Toggle Raw Markdown Editor",
			group: "Note",
			shortcut: "⌘\\",
			keywords: ["markdown", "source", "raw"],
			enabled: true,
			execute: log("toggle-raw"),
		},
		{
			id: "export-word",
			label: "Export Note as Word (.docx)",
			group: "Note",
			keywords: ["export", "docx", "word"],
			enabled: true,
			execute: log("export-word"),
		},
		{
			id: "git-commit",
			label: "Commit & Push Changes",
			group: "Git",
			shortcut: "⌘⇧K",
			keywords: ["git", "commit", "sync"],
			enabled: true,
			execute: log("git-commit"),
		},
		{
			id: "open-settings",
			label: "Open Settings",
			group: "Settings",
			shortcut: "⌘,",
			keywords: ["preferences", "theme", "export"],
			enabled: true,
			execute: log("open-settings"),
		},
	];
}

export function createDesktopSettings(): Settings {
	return {
		github_token: null,
		github_username: "alice-rossi",
		auto_pull_interval_minutes: 5,
		telemetry_consent: false,
		crash_reporting_enabled: true,
		analytics_enabled: false,
		anonymous_id: "sandbox-anon-id",
		release_channel: "stable",
		theme_mode: "light",
		locale: "en",
		ui_zoom: 1,
		editor_font_family: "inter",
		editor_font_size: 15,
		editor_line_height: 1.6,
		editor_max_width: 720,
		show_git_status: true,
		git_enabled: true,
		auto_git_interval_minutes: 10,
		export_folder: "/Users/alice/Downloads",
	} as Settings;
}

export function createDesktopVaultOptions(): VaultOption[] {
	return [
		{
			label: "demo-vault-v2",
			path: "/Users/alice/Vaults/demo-vault-v2",
			color: "blue",
			icon: "notebook",
		},
		{
			label: "Product Research",
			path: "/Users/alice/Vaults/product-research",
			color: "purple",
			icon: "flask",
		},
	];
}

export const SAMPLE_GIT_DIFF = `diff --git a/projects/26q1-tolaria-app.md b/projects/26q1-tolaria-app.md
index 8a12f31..d93e40a 100644
--- a/projects/26q1-tolaria-app.md
+++ b/projects/26q1-tolaria-app.md
@@ -4,7 +4,9 @@ status: Active
 # Build Tolaria App
 
-Review UI changes using static Playwright PNG snapshots.
+Review UI changes directly in the live interactive component catalog.
+
+## Interactive guarantees
+- Same-repo TypeScript compilation catches prop drift before push
+- Fast render-health smoke verifies every screen boots cleanly
`;
