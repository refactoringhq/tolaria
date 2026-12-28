import { X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { type AppLocale, translate } from "../../lib/i18n";
import type { AccessKind } from "../../lib/sharing/guestSeats";
import { type OutgoingShare, personLabel } from "../../lib/sharing/sharesApi";
import { RoleSelect } from "./RoleSelect";
import { ShareRow } from "./ShareRow";
import { kindText } from "./shareRowText";
import type { ShareListActions } from "./useShareListActions";

interface SharePersonRowProps {
	share: OutgoingShare;
	kind: AccessKind;
	/** The list is the whole vault's, so a guest's row names their note. */
	inVault: boolean;
	actions: ShareListActions;
	locale: AppLocale;
}

/** Someone with access, whose role can be changed or taken away. */
export function SharePersonRow({
	share,
	kind,
	inVault,
	actions,
	locale,
}: SharePersonRowProps) {
	const name = personLabel(share.grantee);
	const { email } = share.grantee;
	const detail = (
		<>
			{email && email !== name ? `${email} · ` : null}
			<span data-testid="share-person-kind" data-kind={kind}>
				{kindText(share, { kind, inVault }, locale)}
			</span>
		</>
	);
	return (
		<ShareRow name={name} detail={detail} testId="share-person">
			<RoleSelect
				value={share.role}
				onChange={(role) => void actions.changeRole(share, role)}
				label={translate(locale, "sharing.people.roleLabel", { name })}
				disabled={actions.busy}
				testId="share-person-role"
				locale={locale}
			/>
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				disabled={actions.busy}
				onClick={() => void actions.revoke(share)}
				aria-label={translate(locale, "sharing.people.removeLabel", { name })}
				title={translate(locale, "sharing.people.remove")}
				data-testid="share-person-remove"
			>
				<X />
			</Button>
		</ShareRow>
	);
}
