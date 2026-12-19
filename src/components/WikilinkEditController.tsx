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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type AppLocale, createTranslator } from "../lib/i18n";
import { trackEvent } from "../lib/telemetry";
import { hasCommandModifier } from "../utils/commandModifier";
import { findByNotePath } from "../utils/notePathIdentity";
import { wikilinkTargetInOriginalForm } from "../utils/wikilinkTargetForm";
import { ActionTooltip } from "./ui/action-tooltip";
import { Button } from "./ui/button";
import {
	abandonWikilinkEdit,
	createWikilinkEditSession,
	findWikilinkAtCursor,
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

type EditorComponents = NonNullable<ReturnType<typeof useComponentsContext>>;
type EditorDocument = EditorLike["prosemirrorState"]["doc"];

interface HoveredWikilink {
	link: WikilinkBeforeCursor;
	document: EditorDocument;
}

interface WikilinkEditToolbarProps {
	Components: EditorComponents;
	activeLink: WikilinkBeforeCursor | null;
	label: string;
	open: boolean;
	position: { from: number; to: number } | undefined;
	startEdit: (link: WikilinkBeforeCursor) => void;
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

function wikilinkAtPointer(editor: EditorLike, target: EventTarget | null) {
	if (!(target instanceof Element)) return null;
	const element = target.closest<HTMLElement>(".wikilink[data-target]");
	const view = editor.prosemirrorView;
	if (!element) return null;
	if (!view) return null;
	if (!editor.isEditable) return null;
	try {
		return wikilinkAtPosition(view, view.posAtDOM(element, 0));
	} catch {
		return null;
	}
}

function wikilinkAtPosition(
	view: NonNullable<EditorLike["prosemirrorView"]>,
	pos: number,
) {
	const $pos = view.state.doc.resolve(pos);
	const nodeAfter = $pos.nodeAfter;
	if (nodeAfter?.type.name === "wikilink") {
		const target = String(nodeAfter.attrs.target ?? "");
		if (target) return { pos, target };
	}
	const nodeBefore = $pos.nodeBefore;
	if (nodeBefore?.type.name !== "wikilink") return null;
	const target = String(nodeBefore.attrs.target ?? "");
	return target ? { pos: pos - nodeBefore.nodeSize, target } : null;
}

function wikilinkAtDomSelection(editor: EditorLike) {
	const view = editor.prosemirrorView;
	if (!view) return null;
	const selection = window.getSelection();
	if (!selection) return null;
	if (!selection.isCollapsed) return null;
	const { anchorNode } = selection;
	if (!anchorNode) return null;
	try {
		const pos = view.posAtDOM(anchorNode, selection.anchorOffset);
		return (
			wikilinkAtPosition(view, pos) ??
			wikilinkAtAdjacentSelection(editor, anchorNode, selection.anchorOffset)
		);
	} catch {
		return wikilinkAtAdjacentSelection(
			editor,
			anchorNode,
			selection.anchorOffset,
		);
	}
}

function wikilinkAtAdjacentSelection(
	editor: EditorLike,
	anchorNode: Node,
	anchorOffset: number,
) {
	const element = adjacentWikilinkElement(anchorNode, anchorOffset);
	return element ? wikilinkAtPointer(editor, element) : null;
}

function adjacentWikilinkElement(
	anchorNode: Node,
	anchorOffset: number,
): HTMLElement | null {
	return (
		wikilinkHtmlElementFromNode(
			previousWikilinkSibling(anchorNode, anchorOffset),
		) ??
		wikilinkHtmlElementFromNode(nextWikilinkSibling(anchorNode, anchorOffset))
	);
}

function previousWikilinkSibling(node: Node, offset: number): Node | null {
	if (node instanceof Element) return node.childNodes.item(offset - 1);
	if ((node.textContent ?? "").slice(0, offset).trim()) return null;
	return node.previousSibling;
}

function nextWikilinkSibling(node: Node, offset: number): Node | null {
	if (node instanceof Element) return node.childNodes.item(offset);
	if ((node.textContent ?? "").slice(offset).trim()) return null;
	return node.nextSibling;
}

function wikilinkHtmlElementFromNode(node: Node | null): HTMLElement | null {
	if (!(node instanceof Element)) return null;
	if (node.matches(".wikilink[data-target]")) return node as HTMLElement;
	return node.querySelector<HTMLElement>(".wikilink[data-target]");
}

function isWikilinkEditShortcut(event: KeyboardEvent) {
	if (!hasCommandModifier(event)) return false;
	if (!event.shiftKey) return false;
	return event.key.toLowerCase() === "k";
}

function pointerIsOverToolbar(target: EventTarget | null) {
	return (
		target instanceof Element && Boolean(target.closest(".bn-link-toolbar"))
	);
}

function pointerIsInToolbarGap(
	event: PointerEvent,
	link: HTMLElement | null,
): boolean {
	const linkBounds = link?.getBoundingClientRect();
	const toolbar = document.querySelector<HTMLElement>(".bn-link-toolbar");
	const toolbarBounds = toolbar?.getBoundingClientRect();
	if (!linkBounds || !toolbarBounds) return false;
	return (
		event.clientY >= toolbarBounds.bottom &&
		event.clientY <= linkBounds.top &&
		event.clientX >= Math.min(linkBounds.left, toolbarBounds.left) &&
		event.clientX <= Math.max(linkBounds.right, toolbarBounds.right)
	);
}

function handleEditorPointerMove(
	event: PointerEvent,
	editor: EditorLike,
	setHoveredLink: (link: HoveredWikilink | null) => void,
	hoveredElement: { current: HTMLElement | null },
) {
	const pointedLink = wikilinkAtPointer(editor, event.target);
	const view = editor.prosemirrorView;
	if (pointedLink && view) {
		hoveredElement.current = (event.target as Element).closest<HTMLElement>(
			".wikilink[data-target]",
		);
		setHoveredLink({ link: pointedLink, document: view.state.doc });
		return;
	}
	if (pointerIsOverToolbar(event.target)) return;
	if (!pointerIsInToolbarGap(event, hoveredElement.current)) {
		hoveredElement.current = null;
		setHoveredLink(null);
	}
}

function currentHoveredWikilink(
	editor: EditorLike,
	hovered: HoveredWikilink | null,
): WikilinkBeforeCursor | null {
	const view = editor.prosemirrorView;
	if (!view) return null;
	if (!hovered) return null;
	if (view.state.doc !== hovered.document) return null;
	return wikilinkMatchesAtPosition(
		view.state.doc,
		hovered.link.pos,
		hovered.link.target,
	)
		? hovered.link
		: null;
}

function wikilinkMatchesAtPosition(
	document: EditorDocument,
	pos: number,
	target: string,
): boolean {
	const node = document.nodeAt(pos);
	if (!node) return false;
	if (node.type.name !== "wikilink") return false;
	return String(node.attrs.target ?? "") === target;
}

function requestedWikilinkInCurrentDocument(
	view: NonNullable<EditorLike["prosemirrorView"]>,
	requestedLink: WikilinkBeforeCursor | undefined,
	expectedDocument: EditorDocument | undefined,
): WikilinkBeforeCursor | null {
	if (expectedDocument && view.state.doc !== expectedDocument) return null;
	if (!requestedLink) return findWikilinkAtCursor(view.state);
	return wikilinkMatchesAtPosition(
		view.state.doc,
		requestedLink.pos,
		requestedLink.target,
	)
		? requestedLink
		: null;
}

interface EditorKeyDownContext {
	dom: HTMLElement;
	editor: EditorLike;
	startEdit: (link: WikilinkBeforeCursor) => void;
	view: NonNullable<EditorLike["prosemirrorView"]>;
}

function handleEditorKeyDown(
	event: KeyboardEvent,
	context: EditorKeyDownContext,
) {
	const { dom, editor, startEdit, view } = context;
	if (!(event.target instanceof Node)) return;
	if (!dom.contains(event.target)) return;
	if (!isWikilinkEditShortcut(event)) return;
	const candidate =
		findWikilinkAtCursor(view.state) ?? wikilinkAtDomSelection(editor);
	if (!candidate) return;
	event.preventDefault();
	startEdit(candidate);
}

function useWikilinkInteraction(
	editor: EditorLike,
	startEdit: (link: WikilinkBeforeCursor) => void,
	setHoveredLink: (link: HoveredWikilink | null) => void,
) {
	const hoveredElement = useRef<HTMLElement | null>(null);
	useEffect(() => {
		const view = editor.prosemirrorView;
		const dom = view?.dom;
		if (!view || !dom) return;
		const onPointerMove = (event: PointerEvent) =>
			handleEditorPointerMove(event, editor, setHoveredLink, hoveredElement);
		const onKeyDown = (event: KeyboardEvent) =>
			handleEditorKeyDown(event, { dom, view, editor, startEdit });
		document.addEventListener("pointermove", onPointerMove);
		document.addEventListener("keydown", onKeyDown, true);
		return () => {
			document.removeEventListener("pointermove", onPointerMove);
			document.removeEventListener("keydown", onKeyDown, true);
		};
	}, [editor, startEdit, setHoveredLink]);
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
	return useCallback(
		(
			requestedLink?: WikilinkBeforeCursor,
			expectedDocument?: EditorDocument,
		) => {
			const view = editor.prosemirrorView;
			if (!view) return;
			const link = requestedWikilinkInCurrentDocument(
				view,
				requestedLink,
				expectedDocument,
			);
			if (!link) return;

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
		},
		[editor, sessionRef, suggestionMenu],
	);
}

function WikilinkEditToolbar({
	Components,
	activeLink,
	label,
	open,
	position,
	startEdit,
}: WikilinkEditToolbarProps) {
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
						onClick={() => activeLink && startEdit(activeLink)}
					>
						<PencilSimple size={16} />
					</Button>
				</ActionTooltip>
			</Components.LinkToolbar.Root>
		</PositionPopover>
	);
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
	const [hoveredLink, setHoveredLink] = useState<HoveredWikilink | null>(null);
	const currentHoveredLink = currentHoveredWikilink(editor, hoveredLink);
	const activeLink = currentHoveredLink ?? link;
	const startActiveEdit = useCallback(
		(requestedLink: WikilinkBeforeCursor) => {
			const expectedDocument =
				currentHoveredLink === requestedLink
					? hoveredLink?.document
					: undefined;
			startEdit(requestedLink, expectedDocument);
		},
		[currentHoveredLink, hoveredLink, startEdit],
	);
	const open = Boolean(activeLink) && !menuShown;
	const position =
		open && activeLink
			? { from: activeLink.pos, to: activeLink.pos + 1 }
			: undefined;
	useWikilinkInteraction(editor, startEdit, setHoveredLink);

	if (!Components) return null;

	return (
		<WikilinkEditToolbar
			Components={Components}
			activeLink={activeLink}
			label={label}
			open={open}
			position={position}
			startEdit={startActiveEdit}
		/>
	);
}
