import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { useSharedNotesReader } from "../../hooks/useSharedNotesView";
import { useVaultAccess } from "../../hooks/useVaultAccess";
import type { WebSyncInputs } from "../../hooks/useWebSyncState";
import type { AppLocale } from "../../lib/i18n";
import { isViewOnly } from "../../lib/sharing/vaultAccess";
import { AccountButton } from "../web-chrome/AccountButton";
import { WindowSyncPill } from "../web-chrome/WebSyncPills";
import { WindowCorner } from "../web-chrome/WindowCorner";
import { LinkVisitorPill } from "./LinkVisitorPill";

interface SharedNotesCornerProps {
	sync: WebSyncInputs;
	onOpenSettings: () => void;
}

/** Whoever only reads through a link is no one to the others, so it says nothing to them. */
function VisitorName({ locale }: { locale: AppLocale }) {
	const access = useVaultAccess();
	const edits = access.kind === "shared" && !isViewOnly(access);
	return edits ? <LinkVisitorPill locale={locale} /> : null;
}

/**
 * The window's bottom corner while no sidebar holds these controls: a sync problem, and for
 * people who never have a sidebar here (TOL-637) their account, or who a visitor is to others.
 */
export function SharedNotesCorner({
	sync,
	onOpenSettings,
}: SharedNotesCornerProps) {
	const reader = useSharedNotesReader();
	const { active: phone } = usePhoneNoteStackControls();
	return (
		<WindowCorner>
			{reader === "guest" && !phone && (
				<AccountButton onOpenSettings={onOpenSettings} locale={sync.locale} />
			)}
			{reader === "visitor" && <VisitorName locale={sync.locale} />}
			<WindowSyncPill {...sync} />
		</WindowCorner>
	);
}
