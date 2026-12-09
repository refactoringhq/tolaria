import { useNoteHeadings } from "../hooks/noteHeadingIndex";
import type { VaultEntry } from "../types";
import { findByNotePath } from "../utils/notePathIdentity";
import { resolveEntry, wikilinkHeadingParts } from "../utils/wikilink";
import {
	lookupColorForEntry,
	resolveWikilinkColor,
	type WikilinkColorResult,
} from "../utils/wikilinkColors";
import {
	findHeading,
	type HeadingText,
	type WikilinkHeadingParts,
} from "../utils/wikilinkHeadings";
import { NoteTitleIcon } from "./NoteTitleIcon";
import {
	_wikilinkEntriesRef,
	_wikilinkSourcePathRef,
} from "./wikilinkRenderContext";

type WikilinkTarget = string;

interface LinkedNote extends WikilinkHeadingParts {
	entry: VaultEntry | undefined;
	target: WikilinkTarget;
}

const HEADING_SEPARATOR = " › ";

function linkedNote(target: WikilinkTarget): LinkedNote {
	const entries = _wikilinkEntriesRef.current;
	const parts = wikilinkHeadingParts(entries, target);
	const entry = parts.noteTarget
		? resolveEntry(entries, parts.noteTarget)
		: findByNotePath(entries, _wikilinkSourcePathRef.current);
	return { ...parts, entry, target };
}

function humanizedNoteTarget(noteTarget: WikilinkTarget): string {
	const last = noteTarget.split("/").pop() ?? noteTarget;
	return last.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Priority: pipe label → heading of the same note → note title (› heading). */
function linkText({ entry, heading, noteTarget, target }: LinkedNote): string {
	const pipeIndex = target.indexOf("|");
	if (pipeIndex !== -1) return target.slice(pipeIndex + 1);
	if (!noteTarget && heading) return heading;
	const noteText = entry?.title ?? humanizedNoteTarget(noteTarget);
	return heading ? `${noteText}${HEADING_SEPARATOR}${heading}` : noteText;
}

function linkColor({ entry, target }: LinkedNote): WikilinkColorResult {
	const entries = _wikilinkEntriesRef.current;
	if (!entry || !entries.length) return resolveWikilinkColor(entries, target);
	return { color: lookupColorForEntry(entries, entry), isBroken: false };
}

function headingIsMissing(
	heading: HeadingText | null,
	headings: HeadingText[] | undefined,
): boolean {
	return Boolean(heading && headings && !findHeading(headings, heading));
}

function linkClassName(isBroken: boolean, isPartlyBroken: boolean): string {
	if (isBroken) return "wikilink wikilink--broken";
	return isPartlyBroken ? "wikilink wikilink--partly-broken" : "wikilink";
}

/** A wikilink inside the rich editor, including heading links (`[[Note#Heading]]`). */
export function WikilinkInline({ target }: { target: WikilinkTarget }) {
	const link = linkedNote(target);
	const headings = useNoteHeadings(
		link.heading && link.entry ? link.entry : null,
	);
	const { color, isBroken } = linkColor(link);
	const isPartlyBroken = headingIsMissing(link.heading, headings);
	return (
		<span
			className={linkClassName(isBroken, isPartlyBroken)}
			data-target={target}
			style={{ color }}
		>
			<NoteTitleIcon
				icon={link.entry?.icon ?? null}
				size={14}
				className="mr-1 align-middle"
			/>
			{linkText(link)}
		</span>
	);
}
