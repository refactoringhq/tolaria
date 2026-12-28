import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useNearViewportOnce } from "../../hooks/useNearViewportOnce";
import { type AppLocale, translate } from "../../lib/i18n";
import { PlainListText } from "../note-list/PlainNoteList";
import type { NextPart } from "./useDeletedNotesParts";
import type { DeletedRows } from "./useDeletedRows";
import { useServerAnswer } from "./useServerAnswer";

interface PartProps extends Pick<NextPart, "load"> {
	locale: AppLocale;
}

function NotLoaded({
	retry,
	locale,
}: {
	retry: () => void;
	locale: AppLocale;
}) {
	return (
		<>
			<PlainListText>
				{translate(locale, "deletedNotes.loadFailed")}
			</PlainListText>
			<div className="flex justify-center">
				<Button type="button" variant="outline" size="sm" onClick={retry}>
					{translate(locale, "sharedNotes.tryAgain")}
				</Button>
			</div>
		</>
	);
}

function Loading({ locale }: { locale: AppLocale }) {
	return <PlainListText>{translate(locale, "pulse.loading")}</PlainListText>;
}

function LoadingPart({ load, locale }: PartProps) {
	const { loaded, retry } = useServerAnswer(load);
	return loaded.status === "failed" ? (
		<NotLoaded retry={retry} locale={locale} />
	) : (
		<Loading locale={locale} />
	);
}

/** Asks for the next part as soon as the end of the list comes near. */
function MoreToCome({ load, locale }: PartProps) {
	const mark = useRef<HTMLDivElement>(null);
	const near = useNearViewportOnce(mark);
	return (
		<div className="relative">
			{/* It begins well above the last row, so that more of them are there by then. */}
			<div
				ref={mark}
				aria-hidden="true"
				className="pointer-events-none absolute inset-x-0 bottom-0 h-[600px]"
			/>
			{near ? (
				<LoadingPart load={load} locale={locale} />
			) : (
				<Loading locale={locale} />
			)}
		</div>
	);
}

/** Below the last row: more of them, or what there is to say when there is none. */
export function DeletedNotesListEnd({
	text,
	retry,
	nextPart,
	locale,
}: Omit<DeletedRows, "rows"> & { locale: AppLocale }) {
	if (retry) return <NotLoaded retry={retry} locale={locale} />;
	if (nextPart)
		return (
			<MoreToCome key={nextPart.cursor} load={nextPart.load} locale={locale} />
		);
	return text === null ? null : <PlainListText>{text}</PlainListText>;
}
