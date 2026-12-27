import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import type { SharedNotesReader } from "../../lib/sharing/sharedNotesReader";
import { NoteToolbarActions } from "../breadcrumb-bar/BreadcrumbToolbarActions";
import type { BreadcrumbBarProps } from "../breadcrumb-bar/breadcrumbBarProps";
import { GuestNoteMenu } from "./GuestNoteMenu";
import { VisitorButtons } from "./VisitorButtons";

type SharedNoteActionsProps = Omit<
	BreadcrumbBarProps,
	"barRef" | "wordCount"
> & {
	reader: SharedNotesReader;
	overflowCollapsed: boolean;
};

/**
 * The end of the note's bar for people who don't have the vault (TOL-637). A guest can change
 * how the note looks and take it along; a link's visitor is offered an account of their own.
 */
export function SharedNoteActions({
	reader,
	overflowCollapsed,
	...note
}: SharedNoteActionsProps) {
	const { active: phone } = usePhoneNoteStackControls();
	const { locale = "en" } = note;
	if (reader === "visitor")
		return phone ? null : <VisitorButtons locale={locale} />;
	return (
		<>
			<NoteToolbarActions
				entry={note.entry}
				noteWidth={note.noteWidth}
				onToggleNoteWidth={note.onToggleNoteWidth}
				showTableOfContents={note.showTableOfContents}
				onToggleTableOfContents={note.onToggleTableOfContents}
				forceRawMode
				locale={locale}
			/>
			<GuestNoteMenu {...note} showResponsiveActions={overflowCollapsed} />
		</>
	);
}
