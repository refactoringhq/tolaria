import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useSharing } from "../../hooks/useSharing";
import { shownName } from "../../lib/account/accountNames";
import { type AppLocale, createTranslator } from "../../lib/i18n";
import {
	leaveShare,
	leavingShare,
	stopLeaving,
	subscribeLeavingShare,
} from "../../lib/sharing/leavingShare";
import { type IncomingShare, isWholeVault } from "../../lib/sharing/sharesApi";
import { shareErrorKey } from "./shareView";

/** What the person gives up. A note may reach them with its whole vault as well. */
function consequence(
	share: IncomingShare,
	incoming: readonly IncomingShare[],
	locale: AppLocale,
): string {
	const t = createTranslator(locale);
	const others = incoming.filter(
		({ id, vaultId }) => id !== share.id && vaultId === share.vaultId,
	);
	if (others.some(isWholeVault)) return t("sharing.leave.stillInVault");
	return share.owner
		? t("sharing.leave.text", { owner: shownName(share.owner) })
		: t("sharing.leave.textUnnamed");
}

/** Whether to give up what somebody else shared, wherever the person was asked (TOL-675). */
export function LeaveShareDialog({ locale }: { locale: AppLocale }) {
	const question = useSyncExternalStore(subscribeLeavingShare, leavingShare);
	const { incoming } = useSharing();
	if (!question) return null;
	const { share, title, open, busy, failure } = question;
	const t = createTranslator(locale);
	return (
		<Dialog open={open} onOpenChange={(next) => !next && stopLeaving()}>
			<DialogContent
				showCloseButton={false}
				className="grid-cols-[minmax(0,1fr)] sm:max-w-[420px]"
				data-testid="leave-share-dialog"
			>
				<DialogHeader className="break-words">
					<DialogTitle>{t("sharing.leave.title", { name: title })}</DialogTitle>
					<DialogDescription>
						{consequence(share, incoming, locale)}
					</DialogDescription>
				</DialogHeader>
				{failure && (
					<p role="alert" className="m-0 text-xs text-[var(--accent-red)]">
						{t(shareErrorKey(failure))}
					</p>
				)}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={busy}
						onClick={stopLeaving}
					>
						{t("common.cancel")}
					</Button>
					<Button
						type="button"
						variant="destructive"
						disabled={busy}
						onClick={() => void leaveShare()}
						data-testid="leave-share-confirm"
					>
						{t("sharing.leave.confirm")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
