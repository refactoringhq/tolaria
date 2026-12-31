import { createElement } from "react";
import type { SandboxStorySpec } from "./scenarioTypes.ts";
import {
	AccessRevokedHarness,
	AccountMenuHarness,
	InvitationWelcomeHarness,
	LeaveShareHarness,
	LogOutHarness,
	OnboardingNoVaultHarness,
	RenameVaultHarness,
	ShareDialogHarness,
	SharedNoteGoneHarness,
	SharedStartHarness,
	VaultMenuHarness,
	ViewerHistoryHarness,
} from "./webAccountSharingHarnesses.tsx";

export const WEB_ACCOUNT_SHARING_SCENARIOS: Readonly<
	Record<string, SandboxStorySpec>
> = {
	"account.menu": {
		id: "account.menu",
		controls: [
			{
				id: "plan",
				label: "Billing plan",
				type: "select",
				defaultValue: "active",
				options: [
					{ value: "active", label: "Active Cloud" },
					{ value: "trial-ending", label: "Trial ending" },
					{ value: "past-due", label: "Payment failed" },
					{ value: "ended", label: "Ended" },
					{ value: "no-vault", label: "No own vault" },
				],
			},
			{
				id: "loggedOut",
				label: "Logged out",
				type: "boolean",
				defaultValue: false,
			},
			{
				id: "installable",
				label: "Browser can install the app",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(AccountMenuHarness, { controls }),
	},
	"vault.menu": {
		id: "vault.menu",
		controls: [
			{
				id: "plan",
				label: "Vault state",
				type: "select",
				defaultValue: "active",
				options: [
					{ value: "active", label: "Tolaria Cloud" },
					{ value: "github", label: "GitHub Repo" },
					{ value: "ended", label: "Read-only (ended)" },
				],
			},
		],
		render: (controls) => createElement(VaultMenuHarness, { controls }),
	},
	"vault.rename": {
		id: "vault.rename",
		controls: [
			{
				id: "simulateError",
				label: "Simulate save error",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(RenameVaultHarness, { controls }),
	},
	"account.log-out": {
		id: "account.log-out",
		controls: [
			{
				id: "reason",
				label: "Prompt reason",
				type: "select",
				defaultValue: "unsent-many",
				options: [
					{ value: "unsent-many", label: "3 unsent changes" },
					{ value: "unsent-one", label: "1 unsent change" },
					{ value: "unreachable", label: "Server unreachable" },
				],
			},
			{
				id: "busy",
				label: "Busy state",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(LogOutHarness, { controls }),
	},
	"sharing.enable-link": {
		id: "sharing.enable-link",
		controls: [
			{
				id: "linkOn",
				label: "Public link enabled",
				type: "boolean",
				defaultValue: true,
			},
		],
		render: (controls) =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { withPublicLink: controls.linkOn !== false },
			}),
	},
	"sharing.link-revoked-live": {
		id: "sharing.link-revoked-live",
		controls: [
			{
				id: "linkVisitor",
				label: "Anonymous link visitor",
				type: "boolean",
				defaultValue: false,
			},
			{
				id: "noOwnVault",
				label: "Guest has no own vault",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(AccessRevokedHarness, { controls }),
	},
	"sharing.viewer-history": {
		id: "sharing.viewer-history",
		controls: [],
		render: () => createElement(ViewerHistoryHarness),
	},
	"sharing.note-gone": {
		id: "sharing.note-gone",
		controls: [
			{
				id: "reader",
				label: "Reader role",
				type: "select",
				defaultValue: "guest",
				options: [
					{ value: "guest", label: "Named guest" },
					{ value: "visitor", label: "Link visitor" },
				],
			},
		],
		render: (controls) => createElement(SharedNoteGoneHarness, { controls }),
	},
	"sharing.nothing-shared": {
		id: "sharing.nothing-shared",
		controls: [
			{
				id: "hasOwnVault",
				label: "Has own vault",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(SharedStartHarness, { controls }),
	},
	"sharing.public-links": {
		id: "sharing.public-links",
		controls: [
			{
				id: "linksOn",
				label: "Notes with a public link",
				type: "boolean",
				defaultValue: true,
			},
		],
		render: (controls) =>
			createElement(ShareDialogHarness, {
				notePath: null,
				backendOptions: { withPublicLink: controls.linksOn !== false },
			}),
	},
	"sharing.leave": {
		id: "sharing.leave",
		controls: [
			{
				id: "wholeVault",
				label: "An entire vault",
				type: "boolean",
				defaultValue: false,
			},
		],
		render: (controls) => createElement(LeaveShareHarness, { controls }),
	},
	"invite.compose": {
		id: "invite.compose",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { withPendingInvite: false, withPublicLink: false },
			}),
	},
	"invite.sent": {
		id: "invite.sent",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { withPendingInvite: true },
			}),
	},
	"invite.waiting": {
		id: "invite.waiting",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { withPendingInvite: true, withPublicLink: false },
			}),
	},
	"invite.first-visit": {
		id: "invite.first-visit",
		controls: [
			{
				id: "scope",
				label: "Invitation scope",
				type: "select",
				defaultValue: "note",
				options: [
					{ value: "note", label: "Single note" },
					{ value: "vault", label: "Whole vault" },
				],
			},
		],
		render: (controls) => createElement(InvitationWelcomeHarness, { controls }),
	},
	"invite.vault-member": {
		id: "invite.vault-member",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: null,
				backendOptions: {
					requireSeatConfirmation: true,
					withPendingInvite: true,
				},
			}),
	},
	"invite.guest-cap": {
		id: "invite.guest-cap",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { guestCapReached: true },
			}),
	},
	"invite.vault-away": {
		id: "invite.vault-away",
		controls: [],
		render: () =>
			createElement(ShareDialogHarness, {
				notePath: "roadmap/q1-architecture.md",
				backendOptions: { vaultAway: true },
			}),
	},
	"onboarding.no-vault": {
		id: "onboarding.no-vault",
		controls: [],
		render: () => createElement(OnboardingNoVaultHarness),
	},
};
