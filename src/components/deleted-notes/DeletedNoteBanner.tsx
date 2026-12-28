import { ClockCounterClockwise, Trash } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { useDeletionPeople } from "../../hooks/useDeletedNotes";
import { deletionText } from "../../lib/deletedNotes/deletedNotesText";
import { type AppLocale, translate } from "../../lib/i18n";

interface DeletedNoteBannerProps {
	note: DeletedNote;
	restoring: boolean;
	onRestore: () => void;
	locale: AppLocale;
}

/** Who deleted the note and when, with the way back. In the look of an archived note's banner. */
export function DeletedNoteBanner({
	note,
	restoring,
	onRestore,
	locale,
}: DeletedNoteBannerProps) {
	const people = useDeletionPeople();
	return (
		<div
			className="flex shrink-0 items-center gap-1.5 border-b border-border bg-muted px-4 py-1 text-xs text-muted-foreground"
			data-testid="deleted-note-banner"
		>
			<Trash size={13} weight="bold" className="shrink-0" />
			<span className="min-w-0 truncate">
				{deletionText(note, people, { now: new Date(), locale })}
			</span>
			<Button
				type="button"
				variant="outline"
				size="xs"
				className="ml-auto h-auto shrink-0 gap-1 rounded px-2 py-0.5 text-[11px]"
				disabled={restoring}
				onClick={onRestore}
			>
				<ClockCounterClockwise size={12} />
				{translate(locale, "deletedNotes.restore")}
			</Button>
		</div>
	);
}
