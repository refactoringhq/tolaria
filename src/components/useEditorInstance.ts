import { useCreateBlockNote } from "@blocknote/react";
import { type MutableRefObject, useEffect } from "react";
import {
	emptyImageUploadResult,
	isUnsupportedImageFormatError,
	type UploadImageFileResult,
	uploadImageFile,
} from "../hooks/useImageDrop";
import { type AppLocale, DEFAULT_APP_LOCALE, translate } from "../lib/i18n";
import { localPresenceUser } from "../lib/presenceIdentity";
import { RUNTIME_STYLE_NONCE } from "../lib/runtimeStyleNonce";
import { isRefusedPaste, refusesFiles } from "../lib/sharing/addedFiles";
import { installRichEditorMarkdownSerializer } from "../utils/richEditorMarkdown";
import { installRichEditorSafeTablePaste } from "../utils/richEditorSafeTablePaste";
import { renderCollabCursor } from "./collabCursor";
import type { CollabEditorBinding } from "./collabEditorBinding";
import {
	applyBlockNoteLocale,
	createBlockNoteDictionary,
} from "./editorLocalization";
import { schema } from "./editorSchema";
import { createImeCompositionKeyGuardExtension } from "./imeCompositionKeyGuardExtension";
import { createMarkdownHighlightShortcutExtension } from "./markdownHighlightShortcutExtension";
import { RICH_EDITOR_BLOCKNOTE_PERFORMANCE_OPTIONS } from "./richEditorBlockNoteOptions";
import { createRichEditorBlockSelectionExtension } from "./richEditorBlockSelectionExtension";
import { createRichEditorCodeBlockArrowNavigationExtension } from "./richEditorCodeBlockArrowNavigationExtension";
import { createRichEditorCodeBlockShortcutExtension } from "./richEditorCodeBlockShortcutExtension";
import { createRichEditorCodeBlockTabExtension } from "./richEditorCodeBlockTabExtension";
import { installRichEditorDispatchPerformanceProbe } from "./richEditorDispatchPerformance";
import { createRichEditorEmptyListNavigationExtension } from "./richEditorEmptyListNavigationExtension";
import { createRichEditorMarkdownInputTransformExtension } from "./richEditorInputTransformExtension";
import { createRichEditorListTabExtension } from "./richEditorListTabExtension";
import { handleRemoteRichEditorPaste } from "./richEditorPaste";
import { createRichEditorSafeBlockLiftExtension } from "./richEditorSafeBlockLift";
import { createRichEditorTableEscapeExtension } from "./richEditorTableEscape";
import { createRichEditorTableTabExtension } from "./richEditorTableTabExtension";
import { createRichEditorTextDirectionExtension } from "./richEditorTextDirection";
import { createRichEditorTextTabExtension } from "./richEditorTextTabExtension";
import { createRichEditorTransformErrorRecoveryExtension } from "./richEditorTransformErrorRecoveryExtension";
import { createTodoBlockShortcutExtension } from "./todoBlockShortcutExtension";
import { createTolariaCollapsedSectionsExtension } from "./tolariaCollapsedSectionsDecorations";
import type { ImageImportErrorHandler } from "./useEditorSetup";

const EDITOR_BIDI_DOM_ATTRIBUTES = {
	blockContent: { dir: "auto" },
	inlineContent: { dir: "auto" },
};

function collaborationOptions(binding: CollabEditorBinding, locale: AppLocale) {
	if (binding.kind !== "bound") return undefined;
	const linkVisitor = translate(locale, "collab.presence.linkVisitorShort");
	return {
		fragment: binding.doc.fragment,
		provider: binding.doc.provider,
		user: localPresenceUser(binding.doc.doc.clientID),
		showCursorLabels: "activity" as const,
		renderCursor: (user: Record<string, unknown>) =>
			renderCollabCursor(user, linkVisitor),
	};
}

function imageUploadFailure(
	file: File,
	error: unknown,
	onError: ImageImportErrorHandler | undefined,
): UploadImageFileResult {
	if (!isUnsupportedImageFormatError(error)) throw error;
	onError?.(error);
	return emptyImageUploadResult(file);
}

interface PickedFile {
	file: File;
	vaultPath: string | undefined;
	onError: ImageImportErrorHandler | undefined;
}

async function uploadPickedFile({
	file,
	vaultPath,
	onError,
}: PickedFile): Promise<UploadImageFileResult> {
	if (refusesFiles({ source: "picker", onRefused: onError }))
		throw new Error("Only people with the whole vault can add files");
	try {
		return await uploadImageFile(file, vaultPath);
	} catch (error) {
		return imageUploadFailure(file, error, onError);
	}
}

interface EditorInstanceOptions {
	collabBinding: CollabEditorBinding;
	locale?: AppLocale;
	vaultPathRef: MutableRefObject<string | undefined>;
	activeTabPathRef: MutableRefObject<string | null>;
	onImageImportErrorRef: MutableRefObject<ImageImportErrorHandler | undefined>;
}

export function useEditorInstance({
	collabBinding,
	locale,
	vaultPathRef,
	activeTabPathRef,
	onImageImportErrorRef,
}: EditorInstanceOptions) {
	const editor = useCreateBlockNote({
		...RICH_EDITOR_BLOCKNOTE_PERFORMANCE_OPTIONS,
		schema,
		domAttributes: EDITOR_BIDI_DOM_ATTRIBUTES,
		dictionary: createBlockNoteDictionary(locale),
		collaboration: collaborationOptions(
			collabBinding,
			locale ?? DEFAULT_APP_LOCALE,
		),
		uploadFile: (file: File) =>
			uploadPickedFile({
				file,
				vaultPath: vaultPathRef.current,
				onError: onImageImportErrorRef.current,
			}),
		pasteHandler: (context) => {
			const { clipboardData } = context.event;
			if (isRefusedPaste(clipboardData, onImageImportErrorRef.current))
				return true;
			const pastePath = activeTabPathRef.current;
			return handleRemoteRichEditorPaste(context, {
				canApply: () => activeTabPathRef.current === pastePath,
				vaultPath: vaultPathRef.current,
				onImportResult: ({ failedCount, totalCount }) => {
					if (failedCount > 0) {
						onImageImportErrorRef.current?.({
							failedCount,
							kind: "remote-download",
							totalCount,
						});
					}
				},
			});
		},
		tabBehavior: "prefer-indent",
		_tiptapOptions: { injectNonce: RUNTIME_STYLE_NONCE },
		extensions: [
			createRichEditorTransformErrorRecoveryExtension(),
			createImeCompositionKeyGuardExtension(),
			createRichEditorCodeBlockArrowNavigationExtension(),
			createRichEditorEmptyListNavigationExtension(),
			createRichEditorCodeBlockTabExtension(),
			createRichEditorListTabExtension(),
			createRichEditorSafeBlockLiftExtension(),
			createRichEditorTableTabExtension(),
			createRichEditorTextTabExtension(),
			createRichEditorCodeBlockShortcutExtension(),
			createMarkdownHighlightShortcutExtension(),
			createTodoBlockShortcutExtension(),
			createRichEditorMarkdownInputTransformExtension(),
			createRichEditorTextDirectionExtension(),
			createRichEditorTableEscapeExtension(),
			createRichEditorBlockSelectionExtension(),
			createTolariaCollapsedSectionsExtension(),
		],
	});
	applyBlockNoteLocale(editor, locale);
	installRichEditorMarkdownSerializer(editor);
	installRichEditorSafeTablePaste(editor);
	useEffect(() => {
		installRichEditorDispatchPerformanceProbe(
			editor,
			() => activeTabPathRef.current,
		);
	}, [activeTabPathRef, editor]);
	return editor;
}
