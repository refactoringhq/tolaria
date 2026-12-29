import { NoteCodec } from "../../../packages/markdown-yjs/src/index.ts";

let shared: NoteCodec | null = null;

/** The one codec of this server. It carries a whole editor, so it is made when first needed. */
export function noteCodec(): NoteCodec {
	shared ??= new NoteCodec();
	return shared;
}
