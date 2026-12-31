import { createElement } from "react";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import {
	DeletedNotesHarness,
	OwnerHistoryHarness,
	SessionDialogHarness,
	SessionWritingOnHarness,
	SubscriptionNoticeHarness,
	ToastStageHarness,
	WebConfirmDeleteHarness,
	WebSettingsHarness,
	WebSyncPopoverHarness,
} from "./webLifecycleHarnesses.tsx";

export const WEB_LIFECYCLE_SCENARIOS: Readonly<
	Record<string, SandboxStorySpec>
> = {
	"session.interrupted": {
		id: "session.interrupted",
		controls: [],
		render: () =>
			createElement(SessionDialogHarness, { roleLabel: "Vault owner" }),
	},
	"session.writing-on": {
		id: "session.writing-on",
		controls: [
			{
				id: "unsentCount",
				label: "Unsent edits",
				type: "number",
				defaultValue: 2,
				min: 1,
				max: 10,
			},
		],
		render: (controls) => createElement(SessionWritingOnHarness, { controls }),
	},
	"session.resumed": {
		id: "session.resumed",
		controls: [],
		render: () =>
			createElement(ToastStageHarness, {
				message: "Signed back in — 3 changes sent.",
			}),
	},
	"session.member": {
		id: "session.member",
		controls: [],
		render: () =>
			createElement(SessionDialogHarness, { roleLabel: "Vault member" }),
	},
	"plan.trial-ending": {
		id: "plan.trial-ending",
		controls: [],
		render: () =>
			createElement(SubscriptionNoticeHarness, { preset: "trial-ending" }),
	},
	"plan.payment-notice": {
		id: "plan.payment-notice",
		controls: [],
		render: () =>
			createElement(SubscriptionNoticeHarness, { preset: "past-due" }),
	},
	"plan.ended-vault": {
		id: "plan.ended-vault",
		controls: [],
		render: () =>
			createElement(SubscriptionNoticeHarness, {
				preset: "ended",
				showReadOnlyPill: true,
			}),
	},
	"plan.ended-member": {
		id: "plan.ended-member",
		controls: [],
		render: () =>
			createElement(SubscriptionNoticeHarness, {
				preset: "ended",
				showReadOnlyPill: true,
				memberView: true,
			}),
	},
	"delete.confirm": {
		id: "delete.confirm",
		controls: [
			{
				id: "unlimitedHistory",
				label: "Unlimited Pro retention",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(WebConfirmDeleteHarness, { controls }),
	},
	"delete.undo": {
		id: "delete.undo",
		controls: [],
		render: () =>
			createElement(ToastStageHarness, {
				message: 'Deleted "Q1 Architecture Roadmap".',
				actionLabel: "Undo",
			}),
	},
	"delete.recent": {
		id: "delete.recent",
		controls: [],
		render: () => createElement(DeletedNotesHarness),
	},
	"delete.restored": {
		id: "delete.restored",
		controls: [],
		render: () =>
			createElement(ToastStageHarness, {
				message: 'Restored "Q4 Engineering Retrospective" to notes/.',
			}),
	},
	"delete.preview": {
		id: "delete.preview",
		controls: [],
		render: () => createElement(DeletedNotesHarness, { phonePreview: true }),
	},
	"delete.empty": {
		id: "delete.empty",
		controls: [],
		render: () => createElement(DeletedNotesHarness, { empty: true }),
	},
	"web.workspace.sync-popover": {
		id: "web.workspace.sync-popover",
		controls: [
			{
				id: "kind",
				label: "Sync problem",
				type: "select",
				defaultValue: "offline",
				options: [
					{ value: "offline", label: "Offline" },
					{ value: "conflict", label: "Conflict copy" },
					{ value: "unsent", label: "Unsent queue" },
				],
			},
			{
				id: "showConflictBanner",
				label: "Show conflict notice",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(WebSyncPopoverHarness, { controls }),
	},
	"web.settings.capabilities": {
		id: "web.settings.capabilities",
		controls: [],
		render: () => createElement(WebSettingsHarness),
	},
	"web.history.drawer": {
		id: "web.history.drawer",
		controls: [],
		render: () => createElement(OwnerHistoryHarness),
	},
};
