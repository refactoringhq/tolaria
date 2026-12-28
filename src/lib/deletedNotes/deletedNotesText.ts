import {
	type DeletedNote,
	SERVER_COMMITTER_NAME,
} from "../../../packages/protocol/src/index";
import { type AppLocale, createTranslator, translate } from "../i18n";
import { pastDayText } from "../localeFormats";
import type { ToastContent } from "../toastContent";
import type { ReturnedNote } from "./keptNotes";

/** The names in the list of deleted notes, as far as this page knows whose they are. */
export interface DeletionPeople {
	/** The name this person's own changes carry; null for somebody without an account. */
	me: string | null;
	/** Whose changes carry no name: the vault's owner. */
	owner: "me" | { name: string } | null;
}

function deleterOf(
	{ deletedBy }: DeletedNote,
	{ me, owner }: DeletionPeople,
): DeletionPeople["owner"] {
	if (deletedBy === SERVER_COMMITTER_NAME) return owner;
	return deletedBy === me ? "me" : { name: deletedBy };
}

/** Who deleted the note and when: "Deleted by you on December 26". */
export function deletionText(
	note: DeletedNote,
	people: DeletionPeople,
	when: { now: Date; locale: AppLocale },
): string {
	const t = createTranslator(when.locale);
	const date = pastDayText(new Date(note.deletedAt), when);
	const deleter = deleterOf(note, people);
	if (!deleter) return t("deletedNotes.on", { date });
	if (deleter === "me") return t("deletedNotes.byYou", { date });
	return t("deletedNotes.by", { name: deleter.name, date });
}

/** What the list says when it is empty; `months` is how far back it goes, null for no limit. */
export function noDeletedNotesText(
	months: number | null,
	locale: AppLocale,
): string {
	return months === null
		? translate(locale, "deletedNotes.empty")
		: translate(locale, "deletedNotes.emptySince", { months: String(months) });
}

/** The question before notes are deleted that can be restored later. */
export interface DeletionQuestion {
	title: string;
	message: string;
	confirmLabel: string;
	cancelLabel: string;
	restorable: true;
}

/** How long the notes in a question can be restored; null when no limit is known. */
interface KeptFor {
	months: number | null;
	locale: AppLocale;
}

const ONE_NOTE = {
	title: "deletedNotes.question.one",
	hint: "deletedNotes.question.oneHint",
	hintMonths: "deletedNotes.question.oneHintMonths",
	confirm: "deletedNotes.question.confirmOne",
} as const;

const MANY_NOTES = {
	title: "deletedNotes.question.many",
	hint: "deletedNotes.question.manyHint",
	hintMonths: "deletedNotes.question.manyHintMonths",
	confirm: "deletedNotes.question.confirmMany",
} as const;

/** The question before notes with these titles are deleted. */
export function deletionQuestion(
	titles: readonly string[],
	{ months, locale }: KeptFor,
): DeletionQuestion {
	const t = createTranslator(locale);
	const words = titles.length === 1 ? ONE_NOTE : MANY_NOTES;
	const [title = ""] = titles;
	return {
		title: t(words.title, { title, count: String(titles.length) }),
		message:
			months === null
				? t(words.hint)
				: t(words.hintMonths, { months: String(months) }),
		confirmLabel: t(words.confirm),
		cancelLabel: t("common.cancel"),
		restorable: true,
	};
}

/** What the question about a whole folder says about its notes. */
export function folderDeletionText({ months, locale }: KeptFor): string {
	return months === null
		? translate(locale, "deletedNotes.question.folderHint")
		: translate(locale, "deletedNotes.question.folderHintMonths", {
				months: String(months),
			});
}

export function deletedText(
	titles: readonly string[],
	locale: AppLocale,
): string {
	const [title] = titles;
	return titles.length === 1 && title !== undefined
		? translate(locale, "deletedNotes.deleted", { title })
		: translate(locale, "deletedNotes.deletedMany", {
				count: String(titles.length),
			});
}

/** The name of the folder a note is in; null at the top of the vault. */
function folderName(path: string): string | null {
	return path.split("/").at(-2) ?? null;
}

/** Says that a note is back, and in which folder. */
export function backText(
	{ title, path }: Pick<DeletedNote, "title" | "path">,
	locale: AppLocale,
): string {
	const folder = folderName(path);
	return folder === null
		? translate(locale, "deletedNotes.back", { title })
		: translate(locale, "deletedNotes.backIn", { title, folder });
}

function oneUndoneText(
	note: ReturnedNote | undefined,
	locale: AppLocale,
): ToastContent {
	if (!note) return { text: translate(locale, "deletedNotes.undoFailed") };
	const { title, path } = note.entry;
	return path === note.oldPath
		? backText({ title, path }, locale)
		: { text: translate(locale, "deletedNotes.backAsCopy", { title }) };
}

/** What is said after an "Undo" that was to bring back so many notes. */
export function undoneText(
	returned: readonly ReturnedNote[],
	deletedCount: number,
	locale: AppLocale,
): ToastContent {
	if (deletedCount === 1) return oneUndoneText(returned.at(0), locale);
	return returned.length === deletedCount
		? translate(locale, "deletedNotes.backMany", {
				count: String(deletedCount),
			})
		: { text: translate(locale, "deletedNotes.undoFailedMany") };
}
