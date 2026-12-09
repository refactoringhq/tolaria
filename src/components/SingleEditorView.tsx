import type { useCreateBlockNote } from "@blocknote/react";
import { SingleEditorViewFrame } from "./SingleEditorViewFrame";
import {
	type SingleEditorViewOptions,
	useSingleEditorSuggestionMenu,
	useSingleEditorViewActions,
	useSingleEditorViewCore,
	useSingleEditorViewLifecycle,
} from "./useSingleEditorView";

export function SingleEditorView(options: SingleEditorViewOptions) {
	const {
		currentContent = "",
		editor,
		entries,
		editable = true,
		locale = "en",
	} = options;
	const core = useSingleEditorViewCore(options);
	useSingleEditorViewLifecycle(
		core,
		editor,
		entries,
		options.sourceEntry?.path ?? null,
	);
	const actions = useSingleEditorViewActions(core, editor, entries, editable);
	const suggestionMenuItems = useSingleEditorSuggestionMenu(options, actions);
	return (
		<SingleEditorViewFrame
			currentContent={currentContent}
			cssVars={core.cssVars as React.CSSProperties}
			containerRef={core.containerRef}
			copyTarget={core.copyTarget}
			clearCopyTarget={core.clearCopyTarget}
			editor={editor as ReturnType<typeof useCreateBlockNote>}
			entries={entries}
			locale={locale}
			editable={editable}
			sourceEntry={options.sourceEntry}
			vaultPath={options.vaultPath}
			theme={core.theme}
			isDragOver={core.isDragOver}
			handleCopyCapture={actions.handleCopyCapture}
			handleFocusCapture={actions.handleFocusCapture}
			handleMouseDownCapture={actions.handleMouseDownCapture}
			handleMouseMove={core.handleMouseMove}
			handlePasteCapture={actions.handlePasteCapture}
			handleEditorChange={core.handleEditorChange}
			imageLightbox={{
				image: core.imageLightbox.image,
				locale,
				onClose: core.imageLightbox.close,
			}}
			suggestionMenuItems={suggestionMenuItems}
			runEditorAction={actions.runEditorAction}
			onRecoveryFallback={options.onRecoveryFallback}
		/>
	);
}
