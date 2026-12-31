import { useState } from "react";
import type { TranslationKey } from "../../lib/i18n";
import type { ShareInvitation } from "../../lib/sharing/invitationRecords";
import {
	cancelInvitation,
	changeInvitationRole,
	renewInvitation,
} from "../../lib/sharing/invitations";
import {
	changeShareRole,
	type OutgoingShare,
	personLabel,
	revokeShare,
} from "../../lib/sharing/sharesApi";
import {
	trackInvitation,
	trackShareRevoked,
	trackShareRoleChanged,
} from "../../lib/sharing/sharingAnalytics";
import {
	forgetInvitation,
	forgetOutgoingShare,
	refreshSharing,
	rememberInvitation,
	rememberOutgoingShare,
} from "../../lib/sharing/sharingStore";
import type { SharedRole } from "../../lib/sharing/vaultAccess";
import { writeClipboardText } from "../../utils/clipboardText";
import { invitedName } from "./shareRowText";
import { afterFailure, scopeKind } from "./shareView";
import type { ShareInvite } from "./useShareInvite";

/** What the owner reads once something is done; a change the list shows by itself needs no words. */
interface Said {
	key: TranslationKey;
	name: string;
}

async function changeRole(
	vaultId: string,
	share: OutgoingShare,
	role: SharedRole,
): Promise<null> {
	rememberOutgoingShare(await changeShareRole(vaultId, share, role));
	trackShareRoleChanged(scopeKind(share.scope), role);
	return null;
}

async function revoke(share: OutgoingShare): Promise<Said> {
	await revokeShare(share.id);
	forgetOutgoingShare(share.id);
	trackShareRevoked(scopeKind(share.scope));
	return { key: "sharing.people.removed", name: personLabel(share.grantee) };
}

async function changeInvitation(
	{ id }: ShareInvitation,
	role: SharedRole,
): Promise<null> {
	rememberInvitation(await changeInvitationRole({ id, role }));
	trackInvitation("role_changed");
	return null;
}

async function renew({ id }: ShareInvitation): Promise<Said> {
	const { invitation, sent } = await renewInvitation(id);
	rememberInvitation(invitation);
	trackInvitation("renewed");
	const name = invitedName(invitation);
	if (sent) return { key: "sharing.invitation.sentAgain", name };
	return {
		key: invitation.email
			? "sharing.invitation.notEmailed"
			: "sharing.invitation.renewed",
		name,
	};
}

async function copyLink(invitation: ShareInvitation): Promise<Said> {
	await writeClipboardText(invitation.url);
	trackInvitation("link_copied");
	return { key: "sharing.invitation.copied", name: invitedName(invitation) };
}

async function cancel(invitation: ShareInvitation): Promise<Said> {
	await cancelInvitation(invitation.id);
	forgetInvitation(invitation.id);
	trackInvitation("cancelled");
	return { key: "sharing.invitation.cancelled", name: invitedName(invitation) };
}

/** What the owner can do in the Share dialog's list, one thing at a time; the line under the form says how it went. */
export function useShareListActions(
	vaultId: string,
	{ say, hush }: Pick<ShareInvite, "say" | "hush">,
) {
	const [busy, setBusy] = useState(false);

	const follow = async (change: Promise<Said | null>) => {
		setBusy(true);
		hush();
		try {
			const said = await change;
			if (said) say("success", said.key, { name: said.name });
			void refreshSharing();
		} catch (error) {
			say("error", await afterFailure(error));
		} finally {
			setBusy(false);
		}
	};

	return {
		busy,
		changeRole: (share: OutgoingShare, role: SharedRole) =>
			follow(changeRole(vaultId, share, role)),
		revoke: (share: OutgoingShare) => follow(revoke(share)),
		changeInvitation: (invitation: ShareInvitation, role: SharedRole) =>
			follow(changeInvitation(invitation, role)),
		renew: (invitation: ShareInvitation) => follow(renew(invitation)),
		copyLink: (invitation: ShareInvitation) => follow(copyLink(invitation)),
		cancel: (invitation: ShareInvitation) => follow(cancel(invitation)),
	};
}

export type ShareListActions = ReturnType<typeof useShareListActions>;
