import { type MutableRefObject, useCallback, useEffect, useRef } from "react";
import { type AppLocale, translate } from "../lib/i18n";
import { trackNoteDocumentExportFailed } from "../lib/productAnalytics";
import { isTauri } from "../mock-tauri";
import type { VaultEntry } from "../types";
import {
	exportedLocation,
	exportNoteDocument,
	type InvokeNoteDocumentExport,
	type NoteDocumentExportRequest,
	type NoteDocumentFormat,
} from "../utils/noteDocumentExport";
import { isMarkdownEntry } from "../utils/typeDefinitions";
import { errorMessage } from "../utils/vaultErrors";

interface EditorDocumentExportTab {
	entry: VaultEntry;
	content: string;
}

interface EditorDocumentExportState {
	activeTab: EditorDocumentExportTab | null;
	rawMode: boolean;
	rawLatestContentRef?: MutableRefObject<string | null>;
}

export interface UseEditorDocumentExportParams
	extends EditorDocumentExportState {
	vaultPath?: string;
	locale?: AppLocale;
	onToast?: (message: string | null) => void;
	flushPendingEditorChange?: () => boolean;
	/** Whether the native exporter exists in this window (the desktop app). */
	available?: boolean;
	invokeExport?: InvokeNoteDocumentExport;
	waitForRender?: () => Promise<void>;
}

export type ExportNoteDocument = (format: NoteDocumentFormat) => void;

function waitForTwoFrames(): Promise<void> {
	return new Promise((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
	});
}

/** The Markdown on screen: the raw editor's latest text, or the saved tab content. */
function latestMarkdown({
	activeTab,
	rawMode,
	rawLatestContentRef,
}: EditorDocumentExportState): string {
	const rawContent = rawMode ? rawLatestContentRef?.current : null;
	return rawContent ?? activeTab?.content ?? "";
}

interface ExportRequestSource {
	format: NoteDocumentFormat;
	state: EditorDocumentExportState;
	vaultPath?: string;
}

function exportableEntry(
	activeTab: EditorDocumentExportTab | null,
): VaultEntry | null {
	const entry = activeTab?.entry;
	return entry && isMarkdownEntry(entry) ? entry : null;
}

/** The request for the open note, or `null` when it is not an exportable Markdown note. */
function exportRequest({
	format,
	state,
	vaultPath,
}: ExportRequestSource): NoteDocumentExportRequest | null {
	const entry = exportableEntry(state.activeTab);
	if (!entry || !vaultPath) return null;
	return {
		defaultFilename: entry.filename,
		format,
		markdown: latestMarkdown(state),
		notePath: entry.path,
		vaultPath,
	};
}

interface ExportFeedback {
	locale: AppLocale;
	onToast?: (message: string | null) => void;
}

async function runNoteDocumentExport(
	request: NoteDocumentExportRequest,
	{ locale, onToast }: ExportFeedback,
	invokeExport?: InvokeNoteDocumentExport,
): Promise<void> {
	try {
		const writtenPath = await exportNoteDocument(request, invokeExport);
		if (writtenPath)
			onToast?.(
				translate(locale, "editor.exportDocument.savedIn", {
					...exportedLocation(writtenPath),
				}),
			);
	} catch (error) {
		onToast?.(
			translate(locale, "editor.exportDocument.failed", {
				error: errorMessage(error),
			}),
		);
	}
}

function useLatestExportState(
	state: EditorDocumentExportState,
): MutableRefObject<EditorDocumentExportState> {
	const stateRef = useRef(state);
	useEffect(() => {
		stateRef.current = state;
	});
	return stateRef;
}

/**
 * Exports the open Markdown note as a Word file or a Textbundle. Pending
 * editor changes are flushed first so the export matches what is on screen.
 */
export function useEditorDocumentExport(
	params: UseEditorDocumentExportParams,
): ExportNoteDocument | undefined {
	const {
		activeTab,
		available = isTauri(),
		flushPendingEditorChange,
		invokeExport,
		locale = "en",
		onToast,
		rawLatestContentRef,
		rawMode,
		vaultPath,
		waitForRender = waitForTwoFrames,
	} = params;
	const stateRef = useLatestExportState({
		activeTab,
		rawMode,
		rawLatestContentRef,
	});

	const exportDocument = useCallback(
		async (format: NoteDocumentFormat) => {
			const feedback = { locale, onToast };
			if (!exportRequest({ format, state: stateRef.current, vaultPath })) {
				trackNoteDocumentExportFailed(format, "export_unavailable");
				onToast?.(translate(locale, "editor.exportDocument.unavailable"));
				return;
			}
			if (flushPendingEditorChange?.()) await waitForRender();
			const request = exportRequest({
				format,
				state: stateRef.current,
				vaultPath,
			});
			if (request) await runNoteDocumentExport(request, feedback, invokeExport);
		},
		[
			flushPendingEditorChange,
			invokeExport,
			locale,
			onToast,
			stateRef,
			vaultPath,
			waitForRender,
		],
	);
	const runExport = useCallback<ExportNoteDocument>(
		(format) => void exportDocument(format),
		[exportDocument],
	);

	return available ? runExport : undefined;
}
