import type { useCreateBlockNote } from "@blocknote/react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useDocumentThemeMode } from "../hooks/useDocumentThemeMode";
import { type ImageImportError, useImageDrop } from "../hooks/useImageDrop";
import { useImageLightbox } from "../hooks/useImageLightbox";
import { useEditorTheme } from "../hooks/useTheme";
import type { AppLocale } from "../lib/i18n";
import { observeNativeTextAssistanceDisabled } from "../lib/nativeTextAssistance";
import type { VaultEntry } from "../types";
import {
	activatePlainTextPasteTarget,
	type PlainTextPasteTarget,
	registerPlainTextPasteTarget,
} from "../utils/plainTextPaste";
import { buildTypeEntryMap } from "../utils/typeColors";
import { workspacePathForEntry } from "../utils/workspaces";
import type { BlockNoteRenderRecoveryReason } from "./blockNoteRenderRecovery";
import { useBlockNoteSideMenuHoverGuard } from "./blockNoteSideMenuHoverGuard";
import { refreshCodeBlockSyntaxHighlighting } from "./editorCodeBlockHighlightRefresh";
import { handleEditorCopy } from "./editorCopyHandlers";
import { subscribeRichEditorExternalChange } from "./editorExternalChangeEvents";
import { insertImageBlockAfterCursor } from "./editorImageInsertion";
import {
	_wikilinkEntriesRef,
	_wikilinkSourcePathRef,
} from "./wikilinkRenderContext";
import { observeRichEditorAccessibility } from "./richEditorAccessibility";
import {
	useEditorContainerClickHandler,
	useEditorWhitespaceMouseSelection,
} from "./singleEditorPointerInteractions";
import {
	buildBaseSuggestionItems,
	type SuggestionAction,
	useInsertWikilink,
	useSuggestionMenuItems,
} from "./singleEditorSuggestionItems";
import { useEditorPasteHandler } from "./titleHeadingInteractions";
import { useCodeBlockCopyTarget } from "./useCodeBlockCopyTarget";
import { useCompositionAwareEditorChange } from "./useCompositionAwareEditorChange";
import { useEditorLinkActivation } from "./useEditorLinkActivation";
import { useSeedBlockNoteTableBridge } from "./useSeedBlockNoteTableBridge";
import { useWikilinkHeadingReveal } from "./wikilinkHeadingReveal";

export interface SingleEditorViewOptions {
	currentContent?: string;
	editor: ReturnType<typeof useCreateBlockNote>;
	entries: VaultEntry[];
	onNavigateWikilink: (target: string) => void;
	onChange?: () => void;
	onImageImportError?: (error: ImageImportError) => void;
	onRecoveryFallback?: (reason: BlockNoteRenderRecoveryReason) => void;
	sourceEntry?: VaultEntry | null;
	vaultPath?: string;
	editable?: boolean;
	locale?: AppLocale;
}

function runSuggestionActionSafely({
	action,
	container,
	editor,
}: {
	action: SuggestionAction;
	container: HTMLElement | null;
	editor: ReturnType<typeof useCreateBlockNote>;
}) {
	if (!container?.isConnected) return;
	if (
		editor.domElement instanceof HTMLElement &&
		!editor.domElement.isConnected
	)
		return;
	try {
		action();
	} catch (error) {
		console.warn("[editor] Ignored stale suggestion menu action:", error);
	}
}

function useInsertImageCallback(editor: ReturnType<typeof useCreateBlockNote>) {
	const editorRef = useRef(editor);
	useEffect(() => {
		editorRef.current = editor;
	}, [editor]);
	return useCallback(
		(url: string) => insertImageBlockAfterCursor(editorRef.current, url),
		[],
	);
}

function useRichEditorPlainTextPasteTarget(options: {
	containerRef: React.RefObject<HTMLDivElement | null>;
	editable: boolean;
	editor: ReturnType<typeof useCreateBlockNote>;
	runEditorAction: (action: SuggestionAction) => void;
}) {
	const { containerRef, editable, editor, runEditorAction } = options;
	const targetRef = useRef<PlainTextPasteTarget | null>(null);
	useEffect(() => {
		const target: PlainTextPasteTarget = {
			surface: "rich_editor",
			contains: (element) =>
				Boolean(element && containerRef.current?.contains(element)),
			isConnected: () => containerRef.current?.isConnected === true,
			insert: (text) => {
				if (!editable) return false;
				let inserted = false;
				runEditorAction(() => {
					editor.focus();
					editor.insertInlineContent(text, { updateSelection: true });
					inserted = true;
				});
				return inserted;
			},
		};
		targetRef.current = target;
		const unregister = registerPlainTextPasteTarget(target);
		return () => {
			unregister();
			if (targetRef.current === target) targetRef.current = null;
		};
	}, [containerRef, editable, editor, runEditorAction]);
	return useCallback(() => {
		if (targetRef.current) activatePlainTextPasteTarget(targetRef.current);
	}, []);
}

function linkSourcePaths({
	sourceEntry,
	vaultPath,
}: {
	sourceEntry?: VaultEntry | null;
	vaultPath?: string;
}) {
	if (!sourceEntry) return [undefined, vaultPath] as const;
	return [
		sourceEntry.path,
		workspacePathForEntry(sourceEntry) ?? vaultPath,
	] as const;
}

function useEditorViewPrimaryHandlers(
	editor: ReturnType<typeof useCreateBlockNote>,
	editable: boolean,
	onChange: (() => void) | undefined,
	vaultPath: string | undefined,
) {
	const containerRef = useRef<HTMLDivElement>(null);
	const suppressNextContainerClickRef = useRef(false);
	const handleContainerClick = useEditorContainerClickHandler({
		editable,
		editor,
		suppressNextContainerClickRef,
		vaultPath,
	});
	const handleWhitespaceMouseSelection = useEditorWhitespaceMouseSelection({
		containerRef,
		editable,
		editor,
		suppressNextContainerClickRef,
	});
	const handleEditorChange = useCompositionAwareEditorChange({
		containerRef,
		onChange,
	});
	return {
		containerRef,
		handleContainerClick,
		handleWhitespaceMouseSelection,
		handleEditorChange,
	};
}

function useEditorViewSurface(
	options: SingleEditorViewOptions,
	containerRef: React.RefObject<HTMLDivElement | null>,
) {
	const {
		editor,
		onImageImportError,
		onNavigateWikilink,
		sourceEntry,
		vaultPath,
	} = options;
	const onImageUrl = useInsertImageCallback(editor);
	const { isDragOver } = useImageDrop({
		containerRef,
		onImageImportError,
		onImageUrl,
		vaultPath,
	});
	const imageLightbox = useImageLightbox({ containerRef });
	const {
		clearCopyTarget,
		copyTarget,
		handleFocus: handleCodeBlockCopyFocus,
		handleMouseMove,
	} = useCodeBlockCopyTarget(containerRef);
	useBlockNoteSideMenuHoverGuard(containerRef);
	useEditorLinkActivation(
		containerRef,
		onNavigateWikilink,
		vaultPath,
		...linkSourcePaths({ sourceEntry, vaultPath }),
	);
	return {
		isDragOver,
		imageLightbox,
		clearCopyTarget,
		copyTarget,
		handleCodeBlockCopyFocus,
		handleMouseMove,
	};
}

export function useSingleEditorViewCore(options: SingleEditorViewOptions) {
	const { cssVars } = useEditorTheme();
	const theme = useDocumentThemeMode();
	const primary = useEditorViewPrimaryHandlers(
		options.editor,
		options.editable ?? true,
		options.onChange,
		options.vaultPath,
	);
	const surface = useEditorViewSurface(options, primary.containerRef);
	return { ...primary, ...surface, cssVars, theme };
}

export type SingleEditorCore = ReturnType<typeof useSingleEditorViewCore>;

export function useSingleEditorViewLifecycle(
	core: SingleEditorCore,
	editor: ReturnType<typeof useCreateBlockNote>,
	entries: VaultEntry[],
	sourcePath: string | null = null,
) {
	const { theme, containerRef, handleEditorChange } = core;
	const previousTheme = useRef(theme);
	useWikilinkHeadingReveal(editor);
	useEffect(() => {
		_wikilinkEntriesRef.current = entries;
	}, [entries]);
	useEffect(() => {
		_wikilinkSourcePathRef.current = sourcePath;
	}, [sourcePath]);
	useEffect(() => {
		if (previousTheme.current === theme) return;
		previousTheme.current = theme;
		refreshCodeBlockSyntaxHighlighting(editor);
	}, [editor, theme]);
	useEffect(
		() => subscribeRichEditorExternalChange(editor, handleEditorChange),
		[editor, handleEditorChange],
	);
	useEffect(() => {
		const container = containerRef.current;
		if (!container) return;
		const stopTextObserver = observeNativeTextAssistanceDisabled(container);
		const stopAccessibilityObserver = observeRichEditorAccessibility(container);
		return () => {
			stopTextObserver();
			stopAccessibilityObserver();
		};
	}, [containerRef]);
	useSeedBlockNoteTableBridge(editor);
}

function useSingleEditorActionParts(
	core: SingleEditorCore,
	editor: ReturnType<typeof useCreateBlockNote>,
	entries: VaultEntry[],
	editable: boolean,
) {
	const { containerRef } = core;
	const typeEntryMap = useMemo(() => buildTypeEntryMap(entries), [entries]);
	const baseItems = useMemo(() => buildBaseSuggestionItems(entries), [entries]);
	const runEditorAction = useCallback(
		(action: SuggestionAction) =>
			runSuggestionActionSafely({
				action,
				container: containerRef.current,
				editor,
			}),
		[containerRef, editor],
	);
	const activatePlainTextPaste = useRichEditorPlainTextPasteTarget({
		containerRef,
		editable,
		editor,
		runEditorAction,
	});
	const handlePasteCapture = useEditorPasteHandler({
		editable,
		editor,
		runEditorAction,
	});
	return {
		typeEntryMap,
		baseItems,
		runEditorAction,
		activatePlainTextPaste,
		handlePasteCapture,
	};
}

export function useSingleEditorViewActions(
	core: SingleEditorCore,
	editor: ReturnType<typeof useCreateBlockNote>,
	entries: VaultEntry[],
	editable: boolean,
) {
	const parts = useSingleEditorActionParts(core, editor, entries, editable);
	const { activatePlainTextPaste } = parts;
	const {
		handleCodeBlockCopyFocus,
		handleContainerClick,
		handleWhitespaceMouseSelection,
	} = core;
	const handleFocusCapture = useCallback(
		(event: React.FocusEvent<HTMLDivElement>) => {
			activatePlainTextPaste();
			handleCodeBlockCopyFocus(event);
		},
		[activatePlainTextPaste, handleCodeBlockCopyFocus],
	);
	const handleMouseDownCapture = useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			activatePlainTextPaste();
			handleWhitespaceMouseSelection(event);
		},
		[activatePlainTextPaste, handleWhitespaceMouseSelection],
	);
	const handleCopyCapture = useCallback(
		(event: React.ClipboardEvent<HTMLDivElement>) =>
			handleEditorCopy(event, editor),
		[editor],
	);
	useEffect(() => {
		const container = core.containerRef.current;
		if (!container) return;
		container.addEventListener("click", handleContainerClick);
		return () => container.removeEventListener("click", handleContainerClick);
	}, [core.containerRef, handleContainerClick]);
	return {
		...parts,
		handleContainerClick,
		handleFocusCapture,
		handleMouseDownCapture,
		handleCopyCapture,
	};
}

export function useSingleEditorSuggestionMenu(
	options: SingleEditorViewOptions,
	actions: ReturnType<typeof useSingleEditorViewActions>,
) {
	const {
		editor,
		entries,
		locale = "en",
		onNavigateWikilink,
		sourceEntry,
		vaultPath,
	} = options;
	const insertWikilink = useInsertWikilink(editor, actions.runEditorAction);
	return useSuggestionMenuItems({
		baseItems: actions.baseItems,
		editor,
		entries,
		insertWikilink,
		locale,
		onNavigateWikilink,
		runEditorAction: actions.runEditorAction,
		sourceEntry: sourceEntry ?? undefined,
		typeEntryMap: actions.typeEntryMap,
		vaultPath,
	});
}
