import { CaretLeft } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { type AppLocale, translate } from "../../lib/i18n";
import type { SharedNotesReader } from "../../lib/sharing/sharedNotesReader";
import { PhoneSyncStatus } from "../web-chrome/WebSyncPills";
import { SharedRoleBadge } from "./SharedRoleBadge";
import { TolariaBrand } from "./TolariaBrand";
import { VisitorButtons } from "./VisitorButtons";

interface SharedNotePhoneBarProps {
	reader: SharedNotesReader;
	/** The open note; null while there is none. */
	notePath: string | null;
	locale: AppLocale;
}

function GuestBar({
	notePath,
	locale,
}: Omit<SharedNotePhoneBarProps, "reader">) {
	const { backToList } = usePhoneNoteStackControls();
	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={backToList}
				data-testid="phone-back-to-notes"
			>
				<CaretLeft size={16} weight="regular" />
				{translate(locale, "sharing.sharedWithMe.title")}
			</Button>
			<div className="ms-auto flex shrink-0 items-center gap-2 pe-2">
				<PhoneSyncStatus locale={locale} />
				{notePath && <SharedRoleBadge notePath={notePath} locale={locale} />}
			</div>
		</>
	);
}

/** A phone's bar above a shared note: back to the list for a guest, the way in for a visitor. */
export function SharedNotePhoneBar({
	reader,
	notePath,
	locale,
}: SharedNotePhoneBarProps) {
	return (
		<div className="app__phone-back-bar bg-[var(--surface-sidebar)]">
			{reader === "guest" ? (
				<GuestBar notePath={notePath} locale={locale} />
			) : (
				<>
					<span className="ps-2">
						<TolariaBrand />
					</span>
					<div className="ms-auto flex shrink-0 items-center gap-2">
						<PhoneSyncStatus locale={locale} />
						<VisitorButtons locale={locale} inBar />
					</div>
				</>
			)}
		</div>
	);
}
