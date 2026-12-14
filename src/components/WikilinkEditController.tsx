import type {
	BlockNoteEditor,
	BlockSchema,
	InlineContentSchema,
	StyleSchema,
} from "@blocknote/core";
import { SuggestionMenu } from "@blocknote/core/extensions";
import {
	PositionPopover,
	useBlockNoteEditor,
	useComponentsContext,
	useEditorState,
	useExtension,
	useExtensionState,
} from "@blocknote/react";
import { flip, offset } from "@floating-ui/dom";
import { PencilSimple } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { type AppLocale, createTranslator } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import { findByNotePath } from "../utils/notePathIdentity";
import { wikilinkTargetInOriginalForm } from "../utils/wikilinkTargetForm";
import { ActionTooltip } from "./ui/action-tooltip";
import { Button } from "./ui/button";
import {
	abandonWikilinkEdit,
	createWikilinkEditSession,
	findWikilinkBeforeCursor,
	insertWikilinkEditQuery,
	removeWikilinkForEdit,
	settleWikilinkEdit,
	type WikilinkBeforeCursor,
	type WikilinkEditSession,
} from "./wikilinkEditing";
import {
	_wikilinkEntriesRef,
	_wikilinkSourcePathRef,
} from "./wikilinkRenderContext";

const WIKILINK_TRIGGER = "[[";
const EDIT_POPOVER_OFFSET_PX = 6;

type EditorLike = BlockNoteEditor<
	BlockSchema,
	InlineContentSchema,
	StyleSchema
>;

interface WikilinkEditControllerProps {
	locale: AppLocale;
}

/**
 * Keeps the editor focused, so the cursor stays after the link while the button is pressed.
 * BlockNote's own toolbar buttons focus themselves on mousedown in WebKit, so a plain Button is used.
 */
function keepEditorFocus(event: { preventDefault: () => void }) {
	event.preventDefault();
}

function editableWikilinkBeforeCursor(
	editor: EditorLike,
): WikilinkBeforeCursor | null {
	if (!editor.isEditable || !editor.isFocused()) return null;
	return findWikilinkBeforeCursor(editor.prosemirrorState);
}

/** Puts the original link back, or tidies the picked one, once the note picker closes. */
function pickedTargetInEditedForm(
	originalTarget: string,
	pickedTarget: string,
): string {
	const entries = _wikilinkEntriesRef.current;
	return wikilinkTargetInOriginalForm({
		entries,
		originalTarget,
		pickedTarget,
		sourceEntry: findByNotePath(entries, _wikilinkSourcePathRef.current),
	});
}

type SessionRef = { current: WikilinkEditSession | null };

function settlePendingWikilinkEdit(editor: EditorLike, sessionRef: SessionRef) {
	const session = sessionRef.current;
	if (!session) return;

	sessionRef.current = null;
	const view = editor.prosemirrorView;
	const settle = view
		? settleWikilinkEdit(view.state, session, (pickedTarget) =>
				pickedTargetInEditedForm(session.target, pickedTarget),
			)
		: null;
	if (settle) view?.dispatch(settle);
}

function useSettleWikilinkEditOnMenuClose(
	editor: EditorLike,
	menuShown: boolean,
) {
	const sessionRef = useRef<WikilinkEditSession | null>(null);
	useEffect(() => {
		if (!menuShown) settlePendingWikilinkEdit(editor, sessionRef);
	}, [editor, menuShown]);
	// An editor that goes away mid-edit still gets its link back.
	useEffect(
		() => () => settlePendingWikilinkEdit(editor, sessionRef),
		[editor],
	);
	return sessionRef;
}

/** The picker can refuse to open (for example in code); the link must not stay removed then. */
function abandonPendingWikilinkEdit(
	view: NonNullable<EditorLike["prosemirrorView"]>,
	sessionRef: SessionRef,
) {
	const session = sessionRef.current;
	sessionRef.current = null;
	const restore = session ? abandonWikilinkEdit(view.state, session) : null;
	if (restore) view.dispatch(restore);
}

function useStartWikilinkEdit(editor: EditorLike, sessionRef: SessionRef) {
	const suggestionMenu = useExtension(SuggestionMenu);
	return useCallback(() => {
		const view = editor.prosemirrorView;
		const link = view ? findWikilinkBeforeCursor(view.state) : null;
		if (!view || !link) return;

		sessionRef.current = createWikilinkEditSession(view.state, link);
		view.dispatch(removeWikilinkForEdit(view.state, link));
		suggestionMenu.openSuggestionMenu(WIKILINK_TRIGGER, {
			deleteTriggerCharacter: true,
			ignoreQueryLength: true,
		});
		view.dispatch(insertWikilinkEditQuery(view.state, link.target));
		if (!suggestionMenu.shown()) {
			abandonPendingWikilinkEdit(view, sessionRef);
			return;
		}
		trackEvent("wikilink_edit_started", {
			link_kind: link.target.includes("#") ? "heading" : "note",
		});
	}, [editor, sessionRef, suggestionMenu]);
}

/** Shows an "Edit link" action while the cursor sits right after a wikilink (TOL-566). */
export function WikilinkEditController({
	locale,
}: WikilinkEditControllerProps) {
	const editor = useBlockNoteEditor<
		BlockSchema,
		InlineContentSchema,
		StyleSchema
	>();
	const Components = useComponentsContext();
	const label = useMemo(
		() => createTranslator(locale)("editor.linkAction.edit"),
		[locale],
	);
	const menuShown = useExtensionState(SuggestionMenu, {
		selector: (state) => Boolean(state?.show),
	});
	const link = useEditorState({
		editor,
		selector: ({ editor }) => editableWikilinkBeforeCursor(editor),
	});
	const sessionRef = useSettleWikilinkEditOnMenuClose(editor, menuShown);
	const startEdit = useStartWikilinkEdit(editor, sessionRef);
	const open = Boolean(link) && !menuShown;
	const position =
		open && link ? { from: link.pos, to: link.pos + 1 } : undefined;

	if (!Components) return null;

	return (
		<PositionPopover
			position={position}
			useFloatingOptions={{
				open,
				placement: "top-start",
				middleware: [offset(EDIT_POPOVER_OFFSET_PX), flip()],
			}}
			elementProps={{
				onMouseDownCapture: keepEditorFocus,
				onPointerDownCapture: keepEditorFocus,
				style: { zIndex: 50 },
			}}
		>
			<Components.LinkToolbar.Root className="bn-toolbar bn-link-toolbar">
				<ActionTooltip copy={{ label }}>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label={label}
						onClick={startEdit}
					>
						<PencilSimple size={16} />
					</Button>
				</ActionTooltip>
			</Components.LinkToolbar.Root>
		</PositionPopover>
	);
}
