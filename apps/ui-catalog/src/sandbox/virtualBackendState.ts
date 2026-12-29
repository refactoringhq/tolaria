import type { Account } from "@/lib/account/accountTypes";
import type { ShareInvitation } from "@/lib/sharing/invitationRecords";
import type { ShareLink } from "@/lib/sharing/shareRecords";
import type { IncomingShare, OutgoingShare } from "@/lib/sharing/sharesApi";
import {
	DOC_ID_HEADER,
	PROTOCOL_HEADER,
	PROTOCOL_VERSION,
	type AccessGrant,
	type DeletedNote,
	type NoteCheckpoint,
	type VaultResponse,
} from "../../../../packages/protocol/src/index";
import {
	type AccountPlanPreset,
	createDeletedNotes,
	createIncomingShares,
	createNoteCheckpoints,
	createOutgoingShares,
	createPendingInvitations,
	createPublicLinks,
	createWebAccount,
	createWebVaultMarkdownFiles,
} from "./fixtures/webFixtures.ts";

export type VirtualAccessMode =
	| "owner"
	| "shared-editor"
	| "shared-viewer"
	| "link-view"
	| "link-edit"
	| "revoked";

export interface VirtualBackendOptions {
	accountPreset?: AccountPlanPreset;
	loggedOut?: boolean;
	withPublicLink?: boolean;
	withPendingInvite?: boolean;
	guestCapReached?: boolean;
	/** The vault's server doesn't say which note is shared. */
	vaultAway?: boolean;
	requireSeatConfirmation?: boolean;
	emptyDeleted?: boolean;
	emptyIncoming?: boolean;
	starterVault?: boolean;
	accessMode?: VirtualAccessMode;
	endedSharedVault?: boolean;
	renameError?: boolean;
}

export interface VirtualState {
	account: Account;
	loggedOut: boolean;
	vaultName: string;
	shares: OutgoingShare[];
	invitations: ShareInvitation[];
	incoming: IncomingShare[];
	links: ShareLink[];
	guestCapReached: boolean;
	vaultAway: boolean;
	requireSeatConfirmation: boolean;
	files: Map<string, string>;
	deleted: DeletedNote[];
	checkpoints: NoteCheckpoint[];
	accessMode: VirtualAccessMode;
	endedSharedVault: boolean;
	renameError: boolean;
}

export interface VirtualRequest {
	method: string;
	url: URL;
	bodyText: string;
}

export function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"content-type": "application/json; charset=utf-8",
			[PROTOCOL_HEADER]: PROTOCOL_VERSION,
		},
	});
}

export function textResponse(
	body: string,
	status = 200,
	docId?: string,
): Response {
	const headers: Record<string, string> = {
		"content-type": "text/markdown; charset=utf-8",
		etag: '"sandbox-etag-1"',
		[PROTOCOL_HEADER]: PROTOCOL_VERSION,
	};
	if (docId) headers[DOC_ID_HEADER] = docId;
	return new Response(body, { status, headers });
}

export function parseJsonBody<T>(bodyText: string): T {
	return JSON.parse(bodyText || "{}") as T;
}

export function buildVaultAccess(
	mode: VirtualAccessMode,
): VaultResponse["access"] | undefined {
	if (mode === "owner") return undefined;
	if (mode === "link-view" || mode === "link-edit") {
		const role = mode === "link-edit" ? "editor" : "viewer";
		return {
			subject: "link:lnk_roadmap",
			grants: [{ scope: "roadmap/q1-architecture.md", role }],
		};
	}
	const grants: AccessGrant[] =
		mode === "shared-viewer"
			? [{ scope: "*", role: "viewer" }]
			: [{ scope: "roadmap/q1-architecture.md", role: "editor" }];
	return { subject: "u_clara", grants };
}

export function createVirtualState(opts: VirtualBackendOptions): VirtualState {
	const account = createWebAccount(opts.accountPreset ?? "active");
	return {
		account,
		loggedOut: opts.loggedOut ?? false,
		vaultName: account.vault?.name ?? "Product Notes",
		shares: createOutgoingShares(),
		invitations: opts.withPendingInvite ? createPendingInvitations() : [],
		incoming: opts.emptyIncoming ? [] : createIncomingShares(),
		links: createPublicLinks(opts.withPublicLink ?? false),
		guestCapReached: opts.guestCapReached ?? false,
		vaultAway: opts.vaultAway ?? false,
		requireSeatConfirmation: opts.requireSeatConfirmation ?? false,
		files: createWebVaultMarkdownFiles(opts.starterVault ?? false),
		deleted: opts.emptyDeleted ? [] : createDeletedNotes(),
		checkpoints: createNoteCheckpoints(),
		accessMode: opts.accessMode ?? "owner",
		endedSharedVault: opts.endedSharedVault ?? false,
		renameError: opts.renameError ?? false,
	};
}
