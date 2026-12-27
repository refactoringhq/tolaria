import { DotsThree } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type AppLocale, translate } from "../../lib/i18n";
import type { ShareInvitation } from "../../lib/sharing/invitationRecords";
import { RoleSelect } from "./RoleSelect";
import { ShareRow } from "./ShareRow";
import { invitedName, invitedText, isExpired, kindText } from "./shareRowText";
import type { ShareListActions } from "./useShareListActions";

interface InvitationProps {
	invitation: ShareInvitation;
	/** When the list was opened. */
	now: number;
	actions: ShareListActions;
	locale: AppLocale;
}

/** Someone on GitHub can't be emailed: their link is copied, and only renewed once it has expired. */
function InvitationMenu({ invitation, now, actions, locale }: InvitationProps) {
	const emailed = invitation.email !== null;
	const expired = isExpired(invitation, now);
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					disabled={actions.busy}
					aria-label={translate(locale, "sharing.invitation.menu", {
						name: invitedName(invitation),
					})}
					data-testid="share-invitation-menu"
				>
					<DotsThree weight="bold" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{(emailed || expired) && (
					<DropdownMenuItem
						onSelect={() => void actions.renew(invitation)}
						data-testid="share-invitation-resend"
					>
						{translate(
							locale,
							emailed
								? "sharing.invitation.resend"
								: "sharing.invitation.renew",
						)}
					</DropdownMenuItem>
				)}
				{!expired && (
					<DropdownMenuItem
						onSelect={() => void actions.copyLink(invitation)}
						data-testid="share-invitation-copy"
					>
						{translate(locale, "sharing.invitation.copy")}
					</DropdownMenuItem>
				)}
				<DropdownMenuItem
					variant="destructive"
					onSelect={() => void actions.cancel(invitation)}
					data-testid="share-invitation-cancel"
				>
					{translate(locale, "sharing.invitation.cancel")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** Someone who was invited and hasn't accepted yet (TOL-638). */
export function ShareInvitationRow({
	inVault,
	...shared
}: InvitationProps & { inVault: boolean }) {
	const { invitation, now, actions, locale } = shared;
	const kind = invitation.scope === "*" ? "member" : "guest";
	const detail = `${invitedText(invitation, now, locale)} · ${kindText(invitation, { kind, inVault }, locale)}`;
	return (
		<ShareRow
			name={invitedName(invitation)}
			detail={detail}
			testId="share-invitation"
		>
			<RoleSelect
				value={invitation.role}
				onChange={(role) => void actions.changeInvitation(invitation, role)}
				label={translate(locale, "sharing.people.roleLabel", {
					name: invitedName(invitation),
				})}
				disabled={actions.busy}
				testId="share-invitation-role"
				locale={locale}
			/>
			<InvitationMenu {...shared} />
		</ShareRow>
	);
}
