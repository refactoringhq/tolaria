import type { useCreateBlockNote } from "@blocknote/react";
import { useCallback } from "react";
import {
	type EditorFindMatch,
	type EditorFindOptions,
	nextEditorFindIndex,
	replacementForEditorFindMatch,
} from "../utils/editorFind";

type Editor = ReturnType<typeof useCreateBlockNote>["_tiptapEditor"];
type SetActiveIndex = React.Dispatch<React.SetStateAction<number>>;

type FindQueryState = {
	query: string;
	replacement: string;
	options: EditorFindOptions;
};

type FindActionCallbacks = {
	setActiveIndex: SetActiveIndex;
	selectMatch: (match: EditorFindMatch) => void;
};

type RichEditorFindActionsInput = {
	editor: Editor;
	matches: readonly EditorFindMatch[];
	activeIndex: number;
	activeMatch?: EditorFindMatch;
	find: FindQueryState;
	actions: FindActionCallbacks;
};

type ReplaceAllInput = FindQueryState & {
	editor: Editor;
	matches: readonly EditorFindMatch[];
};

function replaceSingleMatch(
	editor: Editor,
	match: EditorFindMatch,
	{ query, replacement, options }: FindQueryState,
) {
	const text = replacementForEditorFindMatch(
		match,
		query,
		replacement,
		options,
	);
	editor.view.dispatch(editor.state.tr.insertText(text, match.from, match.to));
}

function useRichEditorFindNavigation({
	matches,
	activeIndex,
	actions,
}: Pick<RichEditorFindActionsInput, "matches" | "activeIndex" | "actions">) {
	const { setActiveIndex, selectMatch } = actions;
	const moveMatch = useCallback(
		(direction: 1 | -1) => {
			const index = nextEditorFindIndex(activeIndex, matches.length, direction);
			setActiveIndex(index);
			const match = matches.at(index);
			if (match) selectMatch(match);
		},
		[activeIndex, matches, selectMatch, setActiveIndex],
	);
	const moveNext = useCallback(() => moveMatch(1), [moveMatch]);
	const movePrevious = useCallback(() => moveMatch(-1), [moveMatch]);
	return { moveMatch, moveNext, movePrevious };
}

function useRichEditorFindReplaceCurrent({
	editor,
	activeMatch,
	find,
}: Pick<RichEditorFindActionsInput, "editor" | "activeMatch" | "find">) {
	const { query, replacement, options } = find;
	const replaceCurrent = useCallback(
		(match?: EditorFindMatch) => {
			if (match)
				replaceSingleMatch(editor, match, { query, replacement, options });
		},
		[editor, options, query, replacement],
	);
	const replaceActive = useCallback(
		() => replaceCurrent(activeMatch),
		[activeMatch, replaceCurrent],
	);
	return { replaceActive, replaceCurrent };
}

function useRichEditorFindReplaceAll({
	editor,
	matches,
	find,
	actions,
}: Pick<
	RichEditorFindActionsInput,
	"editor" | "matches" | "find" | "actions"
>) {
	const { query, replacement, options } = find;
	const { setActiveIndex } = actions;
	return useCallback(() => {
		const transaction = createReplaceAllTransaction({
			editor,
			matches,
			query,
			replacement,
			options,
		});
		if (!transaction) return;
		editor.view.dispatch(transaction);
		setActiveIndex(0);
	}, [editor, matches, options, query, replacement, setActiveIndex]);
}

export function useRichEditorFindActions(input: RichEditorFindActionsInput) {
	const { moveMatch, moveNext, movePrevious } =
		useRichEditorFindNavigation(input);
	const { replaceActive, replaceCurrent } =
		useRichEditorFindReplaceCurrent(input);
	const replaceAll = useRichEditorFindReplaceAll(input);

	return {
		moveMatch,
		moveNext,
		movePrevious,
		replaceActive,
		replaceAll,
		replaceCurrent,
	};
}

function createReplaceAllTransaction({
	editor,
	matches,
	query,
	replacement,
	options,
}: ReplaceAllInput) {
	if (!matches.length) return null;
	return matches
		.slice()
		.reverse()
		.reduce((transaction, match) => {
			const text = replacementForEditorFindMatch(
				match,
				query,
				replacement,
				options,
			);
			return transaction.insertText(text, match.from, match.to);
		}, editor.state.tr);
}
