import { Vault } from "@phosphor-icons/react";
import { PlainNoteRow } from "../note-list/PlainNoteRow";
import { isWholeVault, type SharedRow } from "./sharedRows";

interface SharedNoteRowProps {
	row: SharedRow;
	index: number;
	/** It is the note beside the list. */
	selected: boolean;
	onOpen: (row: SharedRow) => void;
}

/** One row of "Shared with me". It says who shared it and what may be done with it. */
export function SharedNoteRow({
	row,
	index,
	selected,
	onOpen,
}: SharedNoteRowProps) {
	const { entry, share, title, detail } = row;
	return (
		<PlainNoteRow
			title={title}
			detail={detail}
			type={entry?.isA ?? null}
			icon={isWholeVault(share) ? Vault : undefined}
			path={share.scope}
			index={index}
			selected={selected}
			onOpen={() => onOpen(row)}
		/>
	);
}
