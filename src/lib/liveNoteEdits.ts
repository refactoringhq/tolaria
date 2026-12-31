import { DOC_META, DOC_META_MAP } from "../../packages/protocol/src/index";
import type { LiveNoteDocument } from "./liveNoteDocuments";

/**
 * When somebody last typed into an open note on this page. The server writes a live document to
 * its file a few seconds later, so until then the file doesn't have those words (TOL-642).
 */
export interface LiveEdit {
	at: number;
	/** The file as it was then. It has the words once its revision is another one. */
	revision: string | undefined;
}

let last: (LiveEdit & { document: LiveNoteDocument }) | null = null;

/** Watches what is typed into the document on this page. Returns the stop. */
export function watchLiveEdits(document: LiveNoteDocument): () => void {
	const { doc, provider } = document;
	const meta = doc.getMap<string>(DOC_META_MAP);
	const remember = (_update: Uint8Array, origin: unknown) => {
		if (origin === provider) return;
		const revision = meta.get(DOC_META.baseRevision);
		last = { document, at: Date.now(), revision };
	};
	doc.on("update", remember);
	return () => doc.off("update", remember);
}

/** The last edit on this page, when it was made in this note. */
export function lastEditOf(path: string): LiveEdit | null {
	if (last?.document.path !== path) return null;
	const { at, revision } = last;
	return { at, revision };
}
