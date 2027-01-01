export interface LiveMountSpec {
	readonly mountKind: "component" | "app-shell";
	readonly componentStoryIds: readonly string[];
}

export const DESKTOP_LIVE_MOUNTS: Readonly<Record<string, LiveMountSpec>> = {
	"desktop.workspace.default": {
		mountKind: "app-shell",
		componentStoryIds: ["tokens.colors", "ui.button"],
	},
	"desktop.workspace.vault-switcher": {
		mountKind: "app-shell",
		componentStoryIds: ["desktop.vault-trigger", "ui.popover"],
	},
	"desktop.workspace.folders": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.scroll-area"],
	},
	"desktop.workspace.inbox": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.badge"],
	},
	"desktop.collections.list": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.badge", "ui.input"],
	},
	"desktop.collections.kanban": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.card", "ui.badge"],
	},
	"desktop.collections.calendar": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.calendar"],
	},
	"desktop.collections.graph": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.slider", "ui.switch"],
	},
	"desktop.editor.rich": {
		mountKind: "app-shell",
		componentStoryIds: ["tokens.typography"],
	},
	"desktop.editor.slash-menu": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.dropdown-menu"],
	},
	"desktop.editor.raw": {
		mountKind: "app-shell",
		componentStoryIds: ["tokens.typography"],
	},
	"desktop.editor.find": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.input", "ui.button"],
	},
	"desktop.editor.inspector": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.badge", "ui.select"],
	},
	"desktop.editor.backlink-preview": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.button", "ui.input"],
	},
	"desktop.editor.callout-style": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.dropdown-menu"],
	},
	"desktop.commands.quick-open": {
		mountKind: "component",
		componentStoryIds: ["desktop.quick-open", "ui.input"],
	},
	"desktop.commands.palette": {
		mountKind: "component",
		componentStoryIds: ["desktop.command-palette", "ui.input"],
	},
	"desktop.commands.create-note": {
		mountKind: "component",
		componentStoryIds: ["desktop.create-note", "ui.dialog", "ui.input"],
	},
	"desktop.commands.create-type": {
		mountKind: "component",
		componentStoryIds: ["desktop.create-type", "ui.dialog", "ui.input"],
	},
	"desktop.commands.create-view": {
		mountKind: "component",
		componentStoryIds: ["desktop.create-view", "ui.dialog", "ui.select"],
	},
	"desktop.git.sync-menu": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.popover", "ui.button"],
	},
	"desktop.git.changes": {
		mountKind: "component",
		componentStoryIds: ["desktop.diff-view"],
	},
	"desktop.git.pulse": {
		mountKind: "component",
		componentStoryIds: ["desktop.diff-view"],
	},
	"desktop.git.commit": {
		mountKind: "component",
		componentStoryIds: ["desktop.commit-dialog", "ui.dialog", "ui.textarea"],
	},
	"desktop.ai.panel": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.textarea", "ui.tabs"],
	},
	"desktop.ai.mcp-setup": {
		mountKind: "component",
		componentStoryIds: ["desktop.mcp-setup", "ui.dialog", "ui.button"],
	},
	"desktop.settings.appearance": {
		mountKind: "component",
		componentStoryIds: ["desktop.accent-picker", "ui.switch", "ui.select"],
	},
	"desktop.settings.git": {
		mountKind: "component",
		componentStoryIds: ["ui.switch", "ui.input"],
	},
	"desktop.settings.export": {
		mountKind: "component",
		componentStoryIds: ["ui.input", "ui.button"],
	},
	"desktop.delete.confirm": {
		mountKind: "component",
		componentStoryIds: ["desktop.confirm-delete", "ui.dialog", "ui.button"],
	},
};

export const WEB_APP_LIVE_MOUNTS: Readonly<Record<string, LiveMountSpec>> = {
	"account.menu": {
		mountKind: "component",
		componentStoryIds: ["web.account-menu", "ui.popover"],
	},
	"vault.menu": {
		mountKind: "component",
		componentStoryIds: ["web.vault-menu", "ui.popover"],
	},
	"vault.rename": {
		mountKind: "component",
		componentStoryIds: ["web.rename-vault", "ui.dialog", "ui.input"],
	},
	"account.log-out": {
		mountKind: "component",
		componentStoryIds: ["web.log-out", "ui.dialog"],
	},
	"sharing.received": {
		mountKind: "app-shell",
		componentStoryIds: ["sharing.role-badge", "sharing.dialog"],
	},
	"sharing.enable-link": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.switch", "ui.select"],
	},
	"sharing.link-view": {
		mountKind: "app-shell",
		componentStoryIds: ["sharing.role-badge", "ui.button"],
	},
	"sharing.link-edit": {
		mountKind: "app-shell",
		componentStoryIds: ["sharing.link-visitor-pill"],
	},
	"sharing.link-revoked-live": {
		mountKind: "component",
		componentStoryIds: ["sharing.access-revoked", "ui.dialog"],
	},
	"sharing.viewer-history": {
		mountKind: "component",
		componentStoryIds: ["desktop.diff-view", "ui.dialog"],
	},
	"sharing.note-gone": {
		mountKind: "component",
		componentStoryIds: ["sharing.note-gone"],
	},
	"sharing.nothing-shared": {
		mountKind: "component",
		componentStoryIds: ["ui.card", "ui.button"],
	},
	"sharing.missing-image": {
		mountKind: "component",
		componentStoryIds: ["sharing.missing-image"],
	},
	"sharing.image-refused": {
		mountKind: "component",
		componentStoryIds: ["desktop.toast"],
	},
	"sharing.public-links": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.select", "ui.dropdown-menu"],
	},
	"sharing.leave": {
		mountKind: "component",
		componentStoryIds: ["ui.dialog", "ui.button"],
	},
	"invite.compose": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.dialog", "ui.input"],
	},
	"invite.sent": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.badge"],
	},
	"invite.waiting": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.dropdown-menu"],
	},
	"invite.first-visit": {
		mountKind: "component",
		componentStoryIds: ["desktop.toast", "sharing.role-badge"],
	},
	"invite.vault-member": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.dialog"],
	},
	"invite.guest-cap": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog", "ui.badge"],
	},
	"invite.vault-away": {
		mountKind: "component",
		componentStoryIds: ["sharing.dialog"],
	},
	"login.return-to-note": {
		mountKind: "app-shell",
		componentStoryIds: ["web.account-menu"],
	},
	"session.interrupted": {
		mountKind: "component",
		componentStoryIds: ["web.session-dialog", "ui.dialog"],
	},
	"session.writing-on": {
		mountKind: "component",
		componentStoryIds: ["web.notice-bar", "web.sync-control"],
	},
	"session.resumed": {
		mountKind: "component",
		componentStoryIds: ["desktop.toast"],
	},
	"session.member": {
		mountKind: "component",
		componentStoryIds: ["web.session-dialog", "ui.dialog"],
	},
	"plan.trial-ending": {
		mountKind: "component",
		componentStoryIds: ["web.notice-bar"],
	},
	"plan.payment-notice": {
		mountKind: "component",
		componentStoryIds: ["web.notice-bar"],
	},
	"plan.ended-vault": {
		mountKind: "component",
		componentStoryIds: [
			"web.notice-bar",
			"web.read-only-pill",
			"web.vault-menu",
		],
	},
	"plan.ended-member": {
		mountKind: "component",
		componentStoryIds: ["web.notice-bar", "web.read-only-pill"],
	},
	"onboarding.no-vault": {
		mountKind: "component",
		componentStoryIds: ["sharing.shared-with-me", "ui.button"],
	},
	"onboarding.ready": {
		mountKind: "app-shell",
		componentStoryIds: ["web.vault-menu", "web.account-menu"],
	},
	"delete.confirm": {
		mountKind: "component",
		componentStoryIds: ["desktop.confirm-delete", "ui.dialog"],
	},
	"delete.undo": {
		mountKind: "component",
		componentStoryIds: ["desktop.toast"],
	},
	"delete.recent": {
		mountKind: "component",
		componentStoryIds: ["ui.scroll-area", "ui.button"],
	},
	"delete.restored": {
		mountKind: "component",
		componentStoryIds: ["desktop.toast"],
	},
	"delete.preview": {
		mountKind: "component",
		componentStoryIds: ["ui.button"],
	},
	"delete.empty": {
		mountKind: "component",
		componentStoryIds: ["ui.card"],
	},
	"web.workspace.frame": {
		mountKind: "app-shell",
		componentStoryIds: ["web.vault-menu", "web.account-menu"],
	},
	"web.workspace.sync-popover": {
		mountKind: "component",
		componentStoryIds: [
			"web.sync-control",
			"web.conflict-notice",
			"web.rejected-offline-notice",
		],
	},
	"web.collections.list": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.badge"],
	},
	"web.collections.kanban": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.card"],
	},
	"web.collections.calendar": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.calendar"],
	},
	"web.collections.graph": {
		mountKind: "app-shell",
		componentStoryIds: ["ui.slider"],
	},
	"web.settings.capabilities": {
		mountKind: "component",
		componentStoryIds: ["desktop.accent-picker", "ui.switch", "ui.select"],
	},
	"web.history.drawer": {
		mountKind: "component",
		componentStoryIds: ["desktop.diff-view", "ui.dialog"],
	},
};

export const LIVE_SCENARIO_MOUNTS: Readonly<Record<string, LiveMountSpec>> = {
	...DESKTOP_LIVE_MOUNTS,
	...WEB_APP_LIVE_MOUNTS,
};

export const SITE_SCENARIO_ROUTES: Readonly<Record<string, string>> = {
	"site.landing": "catalog-data/site/index.html",
	"site.pricing": "catalog-data/site/pricing.html",
	"site.terms": "catalog-data/site/terms.html",
	"site.privacy": "catalog-data/site/privacy.html",
	"site.hosted-privacy": "catalog-data/site/hosted-privacy.html",
};

export function getLiveMountSpec(screenKey: string): LiveMountSpec | undefined {
	return LIVE_SCENARIO_MOUNTS[screenKey];
}
