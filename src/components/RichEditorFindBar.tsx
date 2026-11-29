import type { useCreateBlockNote } from "@blocknote/react";
import { useEffect, useMemo, useRef } from "react";
import type { AppLocale } from "../lib/i18n";
import {
	type EditorFindBarController,
	EditorFindBarView,
} from "./EditorFindBarView";
import type { EditorFindRequest } from "./editorFindTypes";
import { editorFindStatusText } from "./editorFindTypes";
import { useRichEditorFindController } from "./useRichEditorFindController";

export function RichEditorFindBar({
	editor,
	locale = "en",
	path,
	request,
}: {
	editor: ReturnType<typeof useCreateBlockNote>;
	locale?: AppLocale;
	path: string;
	request: EditorFindRequest;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	const controller = useRichEditorFindController({ editor, path, request });
	const viewController = useMemo<EditorFindBarController>(
		() => ({
			caseSensitive: controller.caseSensitive,
			close: controller.close,
			handleFindChange: (event) => controller.changeQuery(event.target.value),
			handleFindKeyDown: controller.handleEnter,
			hasMatches: controller.hasMatches,
			moveNext: controller.moveNext,
			movePrevious: controller.movePrevious,
			query: controller.query,
			regex: controller.regex,
			replaceAll: controller.replaceAll,
			replaceCurrent: controller.replaceCurrent,
			replacement: controller.replacement,
			setReplacement: controller.setReplacement,
			status: editorFindStatusText(
				locale,
				controller.error,
				controller.activeIndex,
				controller.statusCount,
			),
			toggleCaseSensitive: () => controller.setCaseSensitive((value) => !value),
			toggleRegex: () => controller.setRegex((value) => !value),
		}),
		[controller, locale],
	);

	useEffect(() => {
		if (!controller.open) return;
		const frame = requestAnimationFrame(() => {
			inputRef.current?.focus();
			inputRef.current?.select();
		});
		return () => cancelAnimationFrame(frame);
	}, [controller.open, request]);

	if (!controller.open) return null;
	return (
		<div
			className="order-first flex shrink-0 flex-col gap-1.5 border-b px-3 py-2"
			data-testid="rich-editor-find-bar"
			onKeyDownCapture={controller.handleEscape}
			style={{
				background: "var(--surface-editor)",
				borderColor: "var(--border-subtle)",
			}}
		>
			<EditorFindBarView
				controller={viewController}
				id="rich-editor"
				inputRef={inputRef}
				locale={locale}
				onReplaceOpenChange={() => controller.toggleReplace()}
				replaceOpen={controller.replaceOpen}
			/>
		</div>
	);
}
