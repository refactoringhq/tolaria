import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { useCurrentVault } from "../../hooks/useCurrentVault";
import { shownName } from "../../lib/account/accountNames";
import { type AppLocale, translate } from "../../lib/i18n";
import {
	sharedNotesFailed,
	subscribeSharedNotesLoad,
} from "../../lib/sharing/sharedNotesLoad";
import type { SharedNotesReader } from "../../lib/sharing/sharedNotesReader";
import { SharedNoteCrumbs } from "./SharedNoteCrumbs";
import { VisitorButtons } from "./VisitorButtons";

interface SharedNoteGoneProps {
	reader: SharedNotesReader;
	locale: AppLocale;
}

/** The note's bar without a note: whose it was, and the ways on. */
function GoneBar({ reader, locale }: SharedNoteGoneProps) {
	return (
		<div className="breadcrumb-bar flex h-[52px] shrink-0 items-center border-b border-transparent py-1.5 pr-4 pl-[var(--breadcrumb-bar-left-padding,16px)]">
			<SharedNoteCrumbs reader={reader} notePath={null} locale={locale} />
			{reader === "visitor" && (
				<div className="breadcrumb-bar__actions ml-auto flex shrink-0 items-center">
					<VisitorButtons locale={locale} />
				</div>
			)}
		</div>
	);
}

function NotThere({ locale }: { locale: AppLocale }) {
	const owner = useCurrentVault()?.owner;
	return (
		<>
			<p className="m-0 text-[15px]">
				{translate(locale, "sharedNotes.gone.title")}
			</p>
			<span className="text-xs">
				{owner
					? translate(locale, "sharedNotes.gone.hint", {
							name: shownName(owner),
						})
					: translate(locale, "sharedNotes.gone.hintUnnamed")}
			</span>
		</>
	);
}

function NotLoaded({ locale }: { locale: AppLocale }) {
	return (
		<>
			<p className="m-0 text-[15px]">
				{translate(locale, "sharedNotes.gone.failed")}
			</p>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => window.location.reload()}
			>
				{translate(locale, "sharedNotes.tryAgain")}
			</Button>
		</>
	);
}

/**
 * In place of a shared note that can't be opened (TOL-637). Another note never takes its place:
 * whoever follows a link to one note would take the other for it.
 */
export function SharedNoteGone({ reader, locale }: SharedNoteGoneProps) {
	const { active: phone } = usePhoneNoteStackControls();
	const failed = useSyncExternalStore(
		subscribeSharedNotesLoad,
		sharedNotesFailed,
	);
	return (
		<div
			className="editor flex min-h-0 flex-col overflow-hidden bg-background text-foreground"
			data-testid="shared-note-gone"
		>
			{!phone && <GoneBar reader={reader} locale={locale} />}
			<div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
				{failed ? <NotLoaded locale={locale} /> : <NotThere locale={locale} />}
			</div>
		</div>
	);
}
