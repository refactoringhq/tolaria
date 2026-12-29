import type {
	Account,
	AccountBilling,
	NamedPerson,
	VaultDescription,
} from "@/lib/account/accountTypes";
import type { ShareInvitation } from "@/lib/sharing/invitationRecords";
import type { SeatSummary, ShareLink } from "@/lib/sharing/shareRecords";
import type { IncomingShare, OutgoingShare } from "@/lib/sharing/sharesApi";
import type { VaultEntry } from "@/types";
import type {
	DeletedNote,
	NoteCheckpoint,
	VaultEntry as ProtocolVaultEntry,
} from "../../../../../packages/protocol/src/index";

const FIXED_NOW = Date.UTC(2026, 11, 28, 12, 0, 0);
const DAY_MS = 24 * 60 * 60 * 1000;

export const DEMO_OWNER: NamedPerson = {
	userId: "u_alice",
	name: "Alice Rossi",
	email: "alice@example.com",
	github: "alice-rossi",
};

export const DEMO_CLARA: NamedPerson = {
	userId: "u_clara",
	name: "Clara Bianchi",
	email: "clara@example.com",
	github: "clara-bianchi",
};

export const DEMO_MARCO: NamedPerson = {
	userId: "u_marco",
	name: "Marco Conti",
	email: "marco@example.com",
	github: "marco-conti",
};

export type AccountPlanPreset =
	| "active"
	| "trial-ending"
	| "past-due"
	| "ended"
	| "github"
	| "no-vault";

function createBillingForPreset(
	preset: AccountPlanPreset,
): AccountBilling | null {
	if (preset === "no-vault") return null;
	if (preset === "trial-ending") {
		return {
			status: "trialing",
			plan: "cloud",
			interval: "year",
			seats: 1,
			trialEnd: FIXED_NOW + 2 * DAY_MS,
			cancelAtPeriodEnd: false,
			nextCharge: { amount: 9600, currency: "eur" },
			nextPaymentAttempt: null,
			readOnly: false,
			endedAt: null,
			deleteAfter: null,
		};
	}
	if (preset === "past-due") {
		return {
			status: "past_due",
			plan: "cloud",
			interval: "month",
			seats: 2,
			trialEnd: null,
			cancelAtPeriodEnd: false,
			nextCharge: { amount: 2000, currency: "eur" },
			nextPaymentAttempt: FIXED_NOW + 3 * DAY_MS,
			readOnly: false,
			endedAt: null,
			deleteAfter: null,
		};
	}
	if (preset === "ended") {
		return {
			status: "ended",
			plan: "cloud",
			interval: "month",
			seats: 1,
			trialEnd: null,
			cancelAtPeriodEnd: true,
			nextCharge: null,
			nextPaymentAttempt: null,
			readOnly: true,
			endedAt: FIXED_NOW - 5 * DAY_MS,
			deleteAfter: FIXED_NOW + 25 * DAY_MS,
		};
	}
	return {
		status: "active",
		plan: "cloud",
		interval: "year",
		seats: 2,
		trialEnd: null,
		cancelAtPeriodEnd: false,
		nextCharge: { amount: 19200, currency: "eur" },
		nextPaymentAttempt: null,
		readOnly: false,
		endedAt: null,
		deleteAfter: null,
	};
}

export function createWebAccount(preset: AccountPlanPreset): Account {
	return {
		user: {
			id: DEMO_OWNER.userId,
			name: DEMO_OWNER.name ?? "Alice Rossi",
			email: DEMO_OWNER.email,
			github: DEMO_OWNER.github,
		},
		vault:
			preset === "no-vault"
				? null
				: {
						id: "v_demo",
						name: "Product Notes",
						kind: preset === "github" ? "github" : "cloud",
						historyMonths: 1,
					},
		billing: createBillingForPreset(preset),
		shared: 2,
	};
}

export function createVaultDescription(ended = false): VaultDescription {
	return {
		name: "Product Notes",
		owner: DEMO_OWNER,
		readOnly: ended ? { until: FIXED_NOW + 25 * DAY_MS } : null,
		historyMonths: 1,
	};
}

export function createOutgoingShares(): OutgoingShare[] {
	return [
		{
			id: "sh_clara",
			scope: "roadmap/q1-architecture.md",
			title: "Q1 Architecture Roadmap",
			role: "editor",
			grantee: DEMO_CLARA,
		},
		{
			id: "sh_marco",
			scope: "*",
			title: "Product Notes",
			role: "viewer",
			grantee: DEMO_MARCO,
		},
	];
}

export function createPendingInvitations(): ShareInvitation[] {
	return [
		{
			id: "inv_elena",
			scope: "roadmap/q1-architecture.md",
			title: "Q1 Architecture Roadmap",
			role: "editor",
			email: "elena@example.com",
			github: null,
			url: "https://app.tolaria.example/invites/sample-token",
			createdAt: FIXED_NOW - 2 * DAY_MS,
			sentAt: FIXED_NOW - 2 * DAY_MS,
			expiresAt: FIXED_NOW + 12 * DAY_MS,
		},
	];
}

export function createIncomingShares(): IncomingShare[] {
	return [
		{
			id: "in_1",
			vaultId: "v_shared",
			scope: "roadmap/q1-architecture.md",
			role: "editor",
			owner: DEMO_OWNER,
			title: "Q1 Architecture Roadmap",
			vault: { name: "Product Notes" },
		},
		{
			id: "in_2",
			vaultId: "v_shared",
			scope: "specs/sharing-protocol.md",
			role: "viewer",
			owner: DEMO_CLARA,
			title: "Sharing Protocol Notes",
			vault: { name: "Engineering" },
		},
	];
}

export function createPublicLinks(enabled: boolean): ShareLink[] {
	if (!enabled) return [];
	return [
		{
			id: "lnk_roadmap",
			scope: "roadmap/q1-architecture.md",
			role: "editor",
			url: "https://app.tolaria.example/links/sample-roadmap",
		},
	];
}

export function createSeatSummary(guestCapReached: boolean): SeatSummary {
	return {
		paidSeats: 1,
		guestsPerSeat: 5,
		guests: guestCapReached ? 5 : 2,
	};
}

export function createDeletedNotes(): DeletedNote[] {
	return [
		{
			path: "notes/retrospective-q4.md",
			title: "Q4 Engineering Retrospective",
			type: "Note",
			deletedAt: new Date(FIXED_NOW - 3 * 60 * 60 * 1000).toISOString(),
			deletedBy: "Alice Rossi",
			checkpoint: "ckpt_del_1",
		},
		{
			path: "projects/mobile-onboarding.md",
			title: "Mobile Onboarding Draft",
			type: "Project",
			deletedAt: new Date(FIXED_NOW - 2 * DAY_MS).toISOString(),
			deletedBy: "Clara Bianchi",
			checkpoint: "ckpt_del_2",
		},
		{
			path: "notes/vendor-checklist.md",
			title: "Vendor Security Checklist",
			type: "Procedure",
			deletedAt: new Date(FIXED_NOW - 6 * DAY_MS).toISOString(),
			deletedBy: "Alice Rossi",
			checkpoint: "ckpt_del_3",
		},
	];
}

export function createNoteCheckpoints(): NoteCheckpoint[] {
	return [
		{
			id: "ckpt_3",
			time: new Date(FIXED_NOW - 25 * 60 * 1000).toISOString(),
			author: "Alice Rossi",
			message: "Add interactive catalog verification step",
		},
		{
			id: "ckpt_2",
			time: new Date(FIXED_NOW - 4 * 60 * 60 * 1000).toISOString(),
			author: "Clara Bianchi",
			message: "Refine guest seat allowance copy",
		},
		{
			id: "ckpt_1",
			time: new Date(FIXED_NOW - 2 * DAY_MS).toISOString(),
			author: "Alice Rossi",
			message: "Initial Q1 architecture draft",
		},
	];
}

export const CHECKPOINT_BODIES: Readonly<Record<string, string>> = {
	ckpt_3:
		"---\ntype: Project\nstatus: Active\n---\n# Q1 Architecture Roadmap\n\nShip the live interactive UI catalog with real Tolaria components and Cloud HTML previews.\n\n## Milestones\n- Direct component harnesses for Desktop and Web\n- In-frame virtual hosted backend for sharing & billing\n- Fast CI render-health smoke checks\n",
	ckpt_2:
		"---\ntype: Project\nstatus: Active\n---\n# Q1 Architecture Roadmap\n\nShip the living UI catalog for Desktop and Web.\n\n## Milestones\n- Keep Desktop and Web cleanly separated\n- Refine guest seat allowance copy (5 free guests per seat)\n",
	ckpt_1:
		"---\ntype: Project\nstatus: Draft\n---\n# Q1 Architecture Roadmap\n\nInitial draft outlining sharing links, invitations, and account settings.\n",
	ckpt_del_1:
		"---\ntype: Note\n---\n# Q4 Engineering Retrospective\n\n## What went well\n- Unified desktop frame landed on Web (ADR 0344)\n- Sub-second offline note editing with conflict copy safety\n\n## Follow-ups\n- Move UI review to live interactive components\n",
	ckpt_del_2:
		"---\ntype: Project\n---\n# Mobile Onboarding Draft\n\nWalkthrough notes for iOS and iPad first-run setup.\n",
	ckpt_del_3:
		"---\ntype: Procedure\n---\n# Vendor Security Checklist\n\n1. Verify SOC 2 report\n2. Confirm data retention SLA\n3. Review OAuth scopes\n",
};

export function createWebVaultMarkdownFiles(
	starterOnly = false,
): Map<string, string> {
	if (starterOnly) {
		return new Map([
			[
				"Welcome.md",
				"---\ntype: Note\n---\n# Welcome to Tolaria\n\nA short checklist to get started:\n- Try [[Command palette]] with Cmd+K\n- Read [[Bringing notes along]] to import Markdown\n- Adjust appearance in [[Settings]]\n",
			],
			[
				"Command palette.md",
				"---\ntype: Note\n---\n# Command palette\n\nPress Cmd+K anywhere to search notes, create types, or switch collection layouts.\n",
			],
			[
				"Bringing notes along.md",
				"---\ntype: Note\n---\n# Bringing notes along\n\nDrop any Markdown folder or `.zip` archive into your vault.\n",
			],
			[
				"Settings.md",
				"---\ntype: Note\n---\n# Settings\n\nCustomize theme, typography, and sharing preferences for your workspace.\n",
			],
		]);
	}
	return new Map([
		["roadmap/q1-architecture.md", CHECKPOINT_BODIES.ckpt_3],
		[
			"specs/sharing-protocol.md",
			"---\ntype: Note\nstatus: In Progress\n---\n# Sharing Protocol Notes\n\nSigned access tickets enforce read and write scopes at the vault server boundary.\n",
		],
		[
			"projects/live-catalog.md",
			"---\ntype: Project\nstatus: Active\n---\n# Living UI Catalog\n\nReal interactive Tolaria components rendered directly for design review.\n",
		],
		[
			"notes/weekly-review.md",
			"---\ntype: Event\ndate: 2026-12-28\n---\n# Weekly Product Review\n\nReview invitation flows, billing recovery notices, and deleted notes recovery.\n",
		],
	]);
}

function titleFromMarkdown(path: string, body: string): string {
	const match = /^#\s+(.+)$/mu.exec(body);
	if (match?.[1]) return match[1].trim();
	return (path.split("/").at(-1) ?? path).replace(/\.md$/iu, "");
}

function typeFromMarkdown(body: string): string | undefined {
	const match = /^type:\s*(.+)$/mu.exec(body);
	return match?.[1]?.trim();
}

export function buildProtocolEntries(
	files: Map<string, string>,
): ProtocolVaultEntry[] {
	return [...files.entries()].map(([path, content]) => {
		const filename = path.split("/").at(-1) ?? path;
		const title = titleFromMarkdown(path, content);
		const words = content.split(/\s+/u).filter(Boolean).length;
		return {
			path,
			filename,
			title,
			isA: typeFromMarkdown(content) ?? "Note",
			status: "Active",
			fileSize: content.length,
			snippet: content.replace(/^---[\s\S]*?---\s*/u, "").slice(0, 120),
			wordCount: words,
			hasH1: /^#\s+/mu.test(content),
			fileKind: "markdown",
		};
	});
}

export function createSimpleVaultEntries(
	files: Map<string, string>,
): VaultEntry[] {
	return buildProtocolEntries(files).map((entry) => ({
		path: entry.path,
		filename: entry.filename,
		title: entry.title,
		isA: entry.isA ?? "Note",
		aliases: [],
		belongsTo: [],
		relatedTo: [],
		status: entry.status ?? null,
		archived: false,
		modifiedAt: FIXED_NOW,
		createdAt: FIXED_NOW - DAY_MS,
		fileSize: entry.fileSize,
		snippet: entry.snippet,
		wordCount: entry.wordCount,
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
		hasH1: entry.hasH1,
		fileKind: "markdown",
	}));
}
