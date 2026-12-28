import {
	trackNoteDocumentExported,
	trackNoteDocumentExportFailed,
} from "../lib/productAnalytics";

/** The formats a note exports to besides PDF: a Word file or a Textbundle. */
export type NoteDocumentFormat = "docx" | "textbundle";

export interface NoteDocumentExportRequest {
	format: NoteDocumentFormat;
	vaultPath: string;
	notePath: string;
	markdown: string;
	defaultFilename: string;
}

/**
 * Asks the backend to show a save dialog and write the export; `null` means cancelled.
 * The backend treats the request as untrusted: `export_note_document` checks that the note
 * is inside the requested vault and reads only images whose canonical path stays in it.
 */
export type InvokeNoteDocumentExport = (
	request: NoteDocumentExportRequest,
) => Promise<string | null>;

async function invokeNativeNoteDocumentExport(
	request: NoteDocumentExportRequest,
): Promise<string | null> {
	const { invoke } = await import("@tauri-apps/api/core");
	return invoke<string | null>("export_note_document", { request });
}

/**
 * Exports the note's Markdown as it is; the note itself is never written.
 * Resolves with the written path, or `null` when the user cancels the dialog.
 */
export async function exportNoteDocument(
	request: NoteDocumentExportRequest,
	invokeExport: InvokeNoteDocumentExport = invokeNativeNoteDocumentExport,
): Promise<string | null> {
	try {
		const writtenPath = await invokeExport(request);
		if (writtenPath) trackNoteDocumentExported(request.format);
		return writtenPath;
	} catch (error) {
		trackNoteDocumentExportFailed(request.format, "export_error");
		throw error;
	}
}

/** The last path segment, for a short "Exported …" message. */
export function exportedFileName(path: string): string {
	return path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}
