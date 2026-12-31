import type { DeletedNote } from "../../../packages/protocol/src/index";

/** A deleted note as the vault server lists it. */
export function deletedNote(note: Partial<DeletedNote> = {}): DeletedNote {
	return {
		path: "workshops/venue-shortlist.md",
		title: "venue-shortlist",
		type: null,
		deletedAt: "2026-12-26T10:00:00.000Z",
		deletedBy: "Tolaria Remote",
		checkpoint: "a".repeat(40),
		...note,
	};
}
