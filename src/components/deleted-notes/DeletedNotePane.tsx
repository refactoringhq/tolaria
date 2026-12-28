import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { useShownDeletedNote } from "../../lib/deletedNotes/deletedNotesStore";
import { type AppLocale, translate } from "../../lib/i18n";
import type { RemoteNoteHistory } from "../../lib/noteHistory/noteHistoryClient";
import { BreadcrumbSeparator } from "../breadcrumb-bar/BreadcrumbSeparator";
import { DeletedNoteBanner } from "./DeletedNoteBanner";
import { DeletedNoteText } from "./DeletedNoteText";
import {
	type RestoreActions,
	useDeletedNoteRestore,
} from "./useDeletedNoteRestore";
import { useServerAnswer } from "./useServerAnswer";

interface DeletedNotePaneProps {
	app: RestoreActions;
	locale: AppLocale;
}

function fileName({ path }: DeletedNote): string {
	return (path.split("/").at(-1) ?? path).replace(/\.md$/i, "");
}

/** The note's bar with what it was called. Nothing can be done with the note before it is back. */
function NoteBar({ note }: { note: DeletedNote }) {
	return (
		<div className="breadcrumb-bar flex h-[52px] shrink-0 items-center border-b border-transparent py-1.5 pr-4 pl-[var(--breadcrumb-bar-left-padding,16px)]">
			<div className="breadcrumb-bar__title-content flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
				<span className="max-w-full shrink-0 truncate">
					{note.type ?? "Note"}
				</span>
				<BreadcrumbSeparator />
				<span className="min-w-0 truncate">{fileName(note)}</span>
			</div>
		</div>
	);
}

function NotLoaded({
	retry,
	locale,
}: {
	retry: () => void;
	locale: AppLocale;
}) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-muted-foreground">
			<p className="m-0 text-[15px]">
				{translate(locale, "sharedNotes.gone.failed")}
			</p>
			<Button type="button" variant="outline" size="sm" onClick={retry}>
				{translate(locale, "sharedNotes.tryAgain")}
			</Button>
		</div>
	);
}

function NoteText({
	note: { path, checkpoint },
	locale,
}: {
	note: DeletedNote;
	locale: AppLocale;
}) {
	const read = useCallback(
		(client: RemoteNoteHistory) => client.read(path, checkpoint),
		[path, checkpoint],
	);
	const { loaded, retry } = useServerAnswer(read);
	if (loaded.status === "failed") {
		return <NotLoaded retry={retry} locale={locale} />;
	}
	return loaded.status === "ready" ? (
		<DeletedNoteText content={loaded.value} />
	) : null;
}

function ShownNote({
	note,
	app,
	locale,
}: DeletedNotePaneProps & { note: DeletedNote }) {
	const { active: phone } = usePhoneNoteStackControls();
	const { restoring, restore } = useDeletedNoteRestore(app, locale);
	return (
		<div
			className="editor app__deleted-note flex min-h-0 flex-col overflow-hidden bg-background text-foreground"
			data-testid="deleted-note"
		>
			{/* Two frames, as in the editor: its styles draw the panel's edge on the inner one. */}
			<div className="relative flex min-h-0 flex-1">
				<div className="flex min-h-0 min-w-0 flex-1 flex-col">
					{!phone && <NoteBar note={note} />}
					<DeletedNoteBanner
						note={note}
						restoring={restoring}
						onRestore={() => void restore(note)}
						locale={locale}
					/>
					<NoteText note={note} locale={locale} />
				</div>
			</div>
		</div>
	);
}

/** The note chosen in "Recently deleted", to read and to bring back (TOL-642). */
export function DeletedNotePane({ app, locale }: DeletedNotePaneProps) {
	const note = useShownDeletedNote();
	if (!note) return null;
	return (
		<ShownNote
			key={`${note.path} ${note.checkpoint}`}
			note={note}
			app={app}
			locale={locale}
		/>
	);
}
