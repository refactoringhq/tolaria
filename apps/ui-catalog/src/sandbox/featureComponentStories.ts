import { createElement } from "react";
import { DESKTOP_COMPONENT_SCENARIOS } from "./desktopScenarios.ts";
import {
	AccentPickerStory,
	ConflictNoticeStory,
	LinkVisitorPillStory,
	ReadOnlyPillStory,
	SharedRoleBadgeStory,
	SharedWithMeStory,
	VaultTriggerStory,
	WebNoticeBarStory,
} from "./featureComponentHarnesses.tsx";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import { WEB_ACCOUNT_SHARING_SCENARIOS } from "./webAccountSharingScenarios.ts";
import { WEB_LIFECYCLE_SCENARIOS } from "./webLifecycleScenarios.ts";
import { WEB_SHARED_IMAGE_STORIES } from "./webSharedImageScenarios.ts";

export const FEATURE_COMPONENT_STORIES: Readonly<
	Record<string, SandboxStorySpec>
> = {
	"web.account-menu": WEB_ACCOUNT_SHARING_SCENARIOS["account.menu"],
	"web.vault-menu": WEB_ACCOUNT_SHARING_SCENARIOS["vault.menu"],
	"web.notice-bar": {
		id: "web.notice-bar",
		controls: [
			{
				id: "tone",
				label: "Notice tone",
				type: "select",
				defaultValue: "info",
				options: [
					{ value: "info", label: "Info (trial)" },
					{ value: "warning", label: "Warning (past due)" },
					{ value: "danger", label: "Danger (ended)" },
					{ value: "quiet", label: "Quiet (member)" },
				],
			},
		],
		render: (controls) => createElement(WebNoticeBarStory, { controls }),
	},
	"web.sync-control": WEB_LIFECYCLE_SCENARIOS["web.workspace.sync-popover"],
	"web.read-only-pill": {
		id: "web.read-only-pill",
		controls: [],
		render: () => createElement(ReadOnlyPillStory),
	},
	"web.session-dialog": WEB_LIFECYCLE_SCENARIOS["session.interrupted"],
	"web.rename-vault": WEB_ACCOUNT_SHARING_SCENARIOS["vault.rename"],
	"web.log-out": WEB_ACCOUNT_SHARING_SCENARIOS["account.log-out"],
	"web.conflict-notice": {
		id: "web.conflict-notice",
		controls: [],
		render: () => createElement(ConflictNoticeStory, { offline: false }),
	},
	"web.rejected-offline-notice": {
		id: "web.rejected-offline-notice",
		controls: [],
		render: () => createElement(ConflictNoticeStory, { offline: true }),
	},
	"sharing.dialog": WEB_ACCOUNT_SHARING_SCENARIOS["sharing.enable-link"],
	"sharing.shared-with-me": {
		id: "sharing.shared-with-me",
		controls: [],
		render: () => createElement(SharedWithMeStory),
	},
	"sharing.access-revoked":
		WEB_ACCOUNT_SHARING_SCENARIOS["sharing.link-revoked-live"],
	"sharing.note-gone": WEB_ACCOUNT_SHARING_SCENARIOS["sharing.note-gone"],
	"sharing.missing-image": WEB_SHARED_IMAGE_STORIES["sharing.missing-image"],
	"sharing.link-visitor-pill": {
		id: "sharing.link-visitor-pill",
		controls: [],
		render: () => createElement(LinkVisitorPillStory),
	},
	"sharing.role-badge": {
		id: "sharing.role-badge",
		controls: [
			{
				id: "role",
				label: "Granted role",
				type: "select",
				defaultValue: "editor",
				options: [
					{ value: "editor", label: "Can edit" },
					{ value: "viewer", label: "View only" },
				],
			},
		],
		render: (controls) => createElement(SharedRoleBadgeStory, { controls }),
	},
	"desktop.confirm-delete": DESKTOP_COMPONENT_SCENARIOS["desktop.delete.confirm"],
	"desktop.create-note":
		DESKTOP_COMPONENT_SCENARIOS["desktop.commands.create-note"],
	"desktop.create-type":
		DESKTOP_COMPONENT_SCENARIOS["desktop.commands.create-type"],
	"desktop.create-view":
		DESKTOP_COMPONENT_SCENARIOS["desktop.commands.create-view"],
	"desktop.commit-dialog": DESKTOP_COMPONENT_SCENARIOS["desktop.git.commit"],
	"desktop.mcp-setup": DESKTOP_COMPONENT_SCENARIOS["desktop.ai.mcp-setup"],
	"desktop.quick-open":
		DESKTOP_COMPONENT_SCENARIOS["desktop.commands.quick-open"],
	"desktop.command-palette":
		DESKTOP_COMPONENT_SCENARIOS["desktop.commands.palette"],
	"desktop.vault-trigger": {
		id: "desktop.vault-trigger",
		controls: [
			{
				id: "label",
				label: "Vault label",
				type: "text",
				defaultValue: "Product Notes",
			},
		],
		render: (controls) => createElement(VaultTriggerStory, { controls }),
	},
	"desktop.accent-picker": {
		id: "desktop.accent-picker",
		controls: [
			{
				id: "indicator",
				label: "Selection indicator",
				type: "select",
				defaultValue: "check",
				options: [
					{ value: "check", label: "Checkmark" },
					{ value: "border", label: "Ring border" },
				],
			},
		],
		render: (controls) => createElement(AccentPickerStory, { controls }),
	},
	"desktop.toast": WEB_LIFECYCLE_SCENARIOS["delete.undo"],
	"desktop.diff-view": DESKTOP_COMPONENT_SCENARIOS["desktop.git.changes"],
};
