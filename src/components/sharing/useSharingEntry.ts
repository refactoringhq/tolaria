import { useSharing } from "../../hooks/useSharing";
import { useVaultAccess } from "../../hooks/useVaultAccess";
import type { TranslationKey } from "../../lib/i18n";
import { showsOthersVault } from "../../lib/sharing/sharedVaultLocation";
import {
	canChangeVault,
	isLinkVisitor,
	type SharedRole,
	sharedRoleOf,
	type VaultAccessState,
} from "../../lib/sharing/vaultAccess";

export interface SharingEntry {
	/** The server has sharing, or this page shows someone else's vault. */
	available: boolean;
	/** What the user may do in someone else's vault; null in the own one, and until it is known. */
	role: SharedRole | null;
	/** The same in a sentence. */
	roleLabel: TranslationKey | null;
	/** The user's own vault, when this page shows it and its subscription runs: it can be shared from here. */
	ownVaultId: string | null;
	/** The share this page shows was taken back. */
	revoked: boolean;
}

function roleLabelOf(access: VaultAccessState): TranslationKey | null {
	const role = sharedRoleOf(access);
	if (!role) return null;
	if (isLinkVisitor(access))
		return role === "editor"
			? "sharing.status.linkEditor"
			: "sharing.status.linkViewer";
	return role === "editor" ? "sharing.status.editor" : "sharing.status.viewer";
}

/** What the web app offers around sharing (TOL-237) in the vault this page shows. */
export function useSharingEntry(): SharingEntry {
	const sharing = useSharing();
	const access = useVaultAccess();
	const shared = showsOthersVault();
	return {
		available: shared || sharing.status === "available",
		role: shared ? sharedRoleOf(access) : null,
		roleLabel: shared ? roleLabelOf(access) : null,
		ownVaultId: !shared && canChangeVault(access) ? sharing.vaultId : null,
		revoked: access.kind === "revoked",
	};
}
