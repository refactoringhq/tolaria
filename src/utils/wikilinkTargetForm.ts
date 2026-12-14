import type { VaultEntry } from "../types";
import { resolveEntry, wikilinkHeadingParts } from "./wikilink";

type WikilinkTarget = string;

const LABEL_SEPARATOR = "|";

/** The link being edited and the target the user picked in its place. */
export interface WikilinkTargetFormRequest {
	entries: VaultEntry[];
	originalTarget: WikilinkTarget;
	pickedTarget: WikilinkTarget;
	sourceEntry?: VaultEntry;
}

function sameText(left: string, right: string): boolean {
	return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function originalUsesTitle({
	entries,
	originalTarget,
	sourceEntry,
}: WikilinkTargetFormRequest): boolean {
	const entry = resolveEntry(entries, originalTarget, sourceEntry);
	const { noteTarget } = wikilinkHeadingParts(
		entries,
		originalTarget,
		sourceEntry,
	);
	return Boolean(entry?.title) && sameText(noteTarget, entry?.title ?? "");
}

/** A title can stand in a wikilink when it is not empty and has no label separator. */
function isLinkableTitle(title: string): boolean {
	return title.length > 0 && !title.includes(LABEL_SEPARATOR);
}

/** The picked note's title, when a link written with that title opens the same note. */
function pickedTitle({
	entries,
	pickedTarget,
	sourceEntry,
}: WikilinkTargetFormRequest): string | null {
	const entry = resolveEntry(entries, pickedTarget, sourceEntry);
	const title = entry?.title?.trim() ?? "";
	if (!isLinkableTitle(title)) return null;
	return resolveEntry(entries, title, sourceEntry) === entry ? title : null;
}

/**
 * The note picker writes file stems (`[[meeting-notes]]`). When the edited link
 * was written with a note title (`[[Project Plan]]`), the new link keeps that
 * form (`[[Meeting Notes]]`), including a picked heading (`[[Meeting Notes#Agenda]]`)
 * and the edited link's `|label`.
 */
export function wikilinkTargetInOriginalForm(
	request: WikilinkTargetFormRequest,
): WikilinkTarget {
	const [originalTarget = "", ...label] =
		request.originalTarget.split(LABEL_SEPARATOR);
	const target = pickedTargetInForm({ ...request, originalTarget });
	if (label.length === 0 || target.includes(LABEL_SEPARATOR)) return target;
	return [target, ...label].join(LABEL_SEPARATOR);
}

function pickedTargetInForm(
	request: WikilinkTargetFormRequest,
): WikilinkTarget {
	if (!originalUsesTitle(request)) return request.pickedTarget;

	const title = pickedTitle(request);
	if (!title) return request.pickedTarget;

	const { heading } = wikilinkHeadingParts(
		request.entries,
		request.pickedTarget,
		request.sourceEntry,
	);
	return heading ? `${title}#${heading}` : title;
}
