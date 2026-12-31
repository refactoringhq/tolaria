import { useLayoutEffect, useSyncExternalStore } from "react";
import {
	editorBlockElement,
	renderedSectionBlockElements,
	type TolariaBlockNoteEditor,
} from "./tolariaBlockNoteDom";
import {
	collapsedStructureVersion,
	syncCollapsedHiddenBlocks,
} from "./tolariaCollapsedSectionsDecorations";
import {
	type CollapsedHeadingDotsHit,
	collapsedHeadingDotsHitFromEvent,
	collapsedHeadingIdFromDotsEvent,
} from "./tolariaCollapsedSectionsDotsHit";
import {
	type CollapsedHeadingStore,
	type CollapsibleBlock,
	collapsedHeadingStore,
	collapsedSectionRenderState,
	createWeakKeyMap,
	emptyCollapsedSectionRenderState,
	isCollapsibleSectionBlock,
	isListItemBlockType,
	mergeCollapsedSectionRenderStates,
} from "./tolariaCollapsedSectionsModel";
import {
	collapsedSectionRenderStateFromElements,
	renderedBlockElementById,
	renderedListItemHasChildren,
} from "./tolariaCollapsedSectionsRenderedBlocks";
import {
	removeCollapsedSectionStyle,
	syncCollapsedSectionStyle,
} from "./tolariaCollapsedSectionsStyle";

export type { CollapsibleBlock } from "./tolariaCollapsedSectionsModel";
export {
	blockHeadingLevel,
	collapsedSectionEndBlock,
} from "./tolariaCollapsedSectionsModel";

type CollapsedSectionRenderTarget = {
	editor: TolariaBlockNoteEditor;
	editorElement: HTMLElement;
	store: CollapsedHeadingStore;
};
type CollapsedHeadingRenderingController = {
	attachedEditorElement: HTMLElement | null;
	frame: number | null;
	ownerWindow: Window | undefined;
};
const headingCollapseRenderers = createWeakKeyMap<HTMLElement, () => void>();

export function useCollapsedHeadingIds(editor: TolariaBlockNoteEditor) {
	const store = collapsedHeadingStore(editor);
	useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
	return store.collapsedHeadingIds;
}

function collapsedSectionRenderStateFor(
	editor: TolariaBlockNoteEditor,
	editorElement: HTMLElement,
	store: CollapsedHeadingStore,
) {
	const fallbackBlocks = editor.document as readonly CollapsibleBlock[];
	const blockElements = renderedSectionBlockElements(editorElement);
	return mergeCollapsedSectionRenderStates(
		fallbackBlocks.length > 0
			? collapsedSectionRenderState(
					fallbackBlocks,
					store.collapsedHeadingIds,
					store.visibleBlockIds,
				)
			: emptyCollapsedSectionRenderState(),
		blockElements.length > 0
			? collapsedSectionRenderStateFromElements(
					blockElements,
					store.collapsedHeadingIds,
					store.visibleBlockIds,
				)
			: emptyCollapsedSectionRenderState(),
	);
}

function editorView(editor: TolariaBlockNoteEditor) {
	try {
		return editor.prosemirrorView;
	} catch {
		return undefined;
	}
}

// Hidden blocks are marked through editor decorations, so the stylesheet needs one rule for
// them instead of one selector per block (only an editor without the plugin still needs those).
function renderCollapsedSections({
	editor,
	editorElement,
	store,
}: CollapsedSectionRenderTarget) {
	const renderState = collapsedSectionRenderStateFor(
		editor,
		editorElement,
		store,
	);
	const hiddenByDecorations = syncCollapsedHiddenBlocks(
		editorView(editor),
		renderState,
	);
	syncCollapsedSectionStyle(
		editorElement,
		renderState,
		hiddenByDecorations ? "decorated" : "selectors",
	);
}

function applyCollapsedSectionRendering(editor: TolariaBlockNoteEditor) {
	const editorElement = editorBlockElement(editor);
	if (!editorElement) return;

	renderCollapsedSections({
		editor,
		editorElement,
		store: collapsedHeadingStore(editor),
	});
}

function clearCollapsedSectionRendering(
	editor: TolariaBlockNoteEditor,
	editorElement: HTMLElement,
) {
	syncCollapsedHiddenBlocks(
		editorView(editor),
		emptyCollapsedSectionRenderState(),
	);
	removeCollapsedSectionStyle(editorElement);
}

export function collapsedSectionHiddenBlockIds(
	editor: TolariaBlockNoteEditor,
): ReadonlySet<string> {
	const store = collapsedHeadingStore(editor);
	if (store.collapsedHeadingIds.size === 0) return new Set();

	const editorElement = editorBlockElement(editor);
	if (!editorElement) {
		const fallbackBlocks = editor.document as readonly CollapsibleBlock[];
		return collapsedSectionRenderState(
			fallbackBlocks,
			store.collapsedHeadingIds,
			store.visibleBlockIds,
		).hiddenBlockIds;
	}

	return collapsedSectionRenderStateFor(editor, editorElement, store)
		.hiddenBlockIds;
}

export function isCollapsibleSectionBlockForEditor(
	editor: TolariaBlockNoteEditor,
	block: CollapsibleBlock | undefined,
) {
	if (isCollapsibleSectionBlock(block)) return true;
	if (!block || typeof block.id !== "string") return false;
	if (!isListItemBlockType(block.type)) return false;

	const editorElement = editorBlockElement(editor);
	const blockElement = editorElement
		? renderedBlockElementById(editorElement, block.id)
		: undefined;
	return Boolean(blockElement && renderedListItemHasChildren(blockElement));
}

function expandCollapsedHeading(
	target: CollapsedSectionRenderTarget,
	headingId: string,
) {
	const { store } = target;
	const collapsedHeadingIds = new Set(store.collapsedHeadingIds);
	if (!collapsedHeadingIds.delete(headingId)) return;

	store.collapsedHeadingIds = collapsedHeadingIds;
	renderCollapsedSections(target);
	store.emit();
}

function ensureCollapsedHeadingRenderer(
	editor: TolariaBlockNoteEditor,
	editorElement: HTMLElement,
	store = collapsedHeadingStore(editor),
) {
	if (headingCollapseRenderers.has(editorElement)) return;

	const ownerWindow = editorElement.ownerDocument.defaultView;
	if (!ownerWindow) return;

	let frame: number | null = null;
	const target: CollapsedSectionRenderTarget = { editor, editorElement, store };
	let version: number | undefined;
	const apply = () => {
		renderCollapsedSections(target);
		version = collapsedStructureVersion(editorView(editor));
	};
	const scheduleApply = () => {
		if (frame !== null) return;
		frame = ownerWindow.requestAnimationFrame(() => {
			frame = null;
			apply();
		});
	};
	// The plugin already moves decorations through inline edits. A structural edit must
	// still schedule a scan even if another keystroke arrives before the next frame.
	const onDocumentChange = () => {
		const next = collapsedStructureVersion(editorView(editor));
		if (next !== undefined && next === version) return;
		scheduleApply();
	};
	const mutationObserver = new ownerWindow.MutationObserver(onDocumentChange);
	mutationObserver.observe(editorElement, {
		childList: true,
		subtree: true,
	});
	let hoveredDotsElement: HTMLElement | null = null;
	const setHoveredDotsHit = (hit?: CollapsedHeadingDotsHit) => {
		if (hoveredDotsElement && hoveredDotsElement !== hit?.inlineContent) {
			hoveredDotsElement.style.removeProperty("cursor");
			delete hoveredDotsElement.dataset.tolariaDotsHover;
		}

		hoveredDotsElement = hit?.inlineContent ?? null;
		if (hoveredDotsElement) {
			editorElement.style.setProperty("cursor", "pointer");
			hoveredDotsElement.style.setProperty("cursor", "pointer");
			hoveredDotsElement.dataset.tolariaDotsHover = "";
		} else {
			editorElement.style.removeProperty("cursor");
		}
	};
	const handleCollapsedHeadingMouseMove = (event: MouseEvent) => {
		setHoveredDotsHit(
			collapsedHeadingDotsHitFromEvent(editorElement, store, event),
		);
	};
	const handleCollapsedHeadingMouseLeave = () => {
		setHoveredDotsHit();
	};
	const handleCollapsedHeadingMouseDown = (event: MouseEvent) => {
		if (!collapsedHeadingIdFromDotsEvent(editorElement, store, event)) return;

		event.preventDefault();
		event.stopPropagation();
	};
	const handleCollapsedHeadingClick = (event: MouseEvent) => {
		const headingId = collapsedHeadingIdFromDotsEvent(
			editorElement,
			store,
			event,
		);
		if (!headingId) return;

		event.preventDefault();
		event.stopPropagation();
		setHoveredDotsHit();
		expandCollapsedHeading(target, headingId);
	};
	editorElement.addEventListener(
		"mousemove",
		handleCollapsedHeadingMouseMove,
		true,
	);
	editorElement.addEventListener(
		"mouseleave",
		handleCollapsedHeadingMouseLeave,
		true,
	);
	editorElement.addEventListener(
		"mousedown",
		handleCollapsedHeadingMouseDown,
		true,
	);
	editorElement.addEventListener("click", handleCollapsedHeadingClick, true);
	const unsubscribeStore = store.subscribe(scheduleApply);
	const unsubscribeEditorChange = editor.onChange(onDocumentChange);
	const cleanup = () => {
		if (frame !== null) ownerWindow.cancelAnimationFrame(frame);
		mutationObserver.disconnect();
		setHoveredDotsHit();
		editorElement.removeEventListener(
			"mousemove",
			handleCollapsedHeadingMouseMove,
			true,
		);
		editorElement.removeEventListener(
			"mouseleave",
			handleCollapsedHeadingMouseLeave,
			true,
		);
		editorElement.removeEventListener(
			"mousedown",
			handleCollapsedHeadingMouseDown,
			true,
		);
		editorElement.removeEventListener(
			"click",
			handleCollapsedHeadingClick,
			true,
		);
		clearCollapsedSectionRendering(editor, editorElement);
		unsubscribeEditorChange();
		unsubscribeStore();
	};

	headingCollapseRenderers.set(editorElement, cleanup);
	apply();
}

function releaseCollapsedHeadingRenderer(editorElement: HTMLElement) {
	const cleanup = headingCollapseRenderers.get(editorElement);
	if (!cleanup) return;

	cleanup();
	headingCollapseRenderers.delete(editorElement);
}

function toggledCollapsedHeadingIds(
	collapsedHeadingIds: ReadonlySet<string>,
	headingId: string,
) {
	const nextCollapsedHeadingIds = new Set(collapsedHeadingIds);
	if (nextCollapsedHeadingIds.has(headingId))
		nextCollapsedHeadingIds.delete(headingId);
	else nextCollapsedHeadingIds.add(headingId);
	return nextCollapsedHeadingIds;
}

function releaseCurrentCollapsedHeadingRenderer(
	editor: TolariaBlockNoteEditor,
) {
	const currentEditorElement = editorBlockElement(editor);
	if (currentEditorElement)
		releaseCollapsedHeadingRenderer(currentEditorElement);
}

function releaseCollapsedHeadingRendererForToggle(
	editor: TolariaBlockNoteEditor,
	editorElement: HTMLElement | undefined,
) {
	if (editorElement) releaseCollapsedHeadingRenderer(editorElement);
	else releaseCurrentCollapsedHeadingRenderer(editor);
}

function applyCollapsedHeadingToggleRendering(options: {
	editor: TolariaBlockNoteEditor;
	editorElement?: HTMLElement;
	store: CollapsedHeadingStore;
}) {
	const { editor, editorElement, store } = options;

	if (store.collapsedHeadingIds.size === 0) {
		releaseCollapsedHeadingRendererForToggle(editor, editorElement);
		return;
	}

	if (!editorElement) {
		applyCollapsedSectionRendering(editor);
		return;
	}

	ensureCollapsedHeadingRenderer(editor, editorElement, store);
	renderCollapsedSections({ editor, editorElement, store });
}

export function keepBlockVisibleOutsideCollapsedSection(
	editor: TolariaBlockNoteEditor,
	blockId: string,
) {
	const store = collapsedHeadingStore(editor);
	store.visibleBlockIds.add(blockId);
	applyCollapsedSectionRendering(editor);
}

function releaseAttachedCollapsedHeadingRenderer(
	controller: CollapsedHeadingRenderingController,
) {
	if (controller.attachedEditorElement)
		releaseCollapsedHeadingRenderer(controller.attachedEditorElement);
	controller.attachedEditorElement = null;
}

function scheduleCollapsedHeadingController(
	controller: CollapsedHeadingRenderingController,
	attachController: () => void,
) {
	if (controller.frame !== null || !controller.ownerWindow) return;
	controller.frame =
		controller.ownerWindow.requestAnimationFrame(attachController);
}

function cleanupCollapsedHeadingController(
	controller: CollapsedHeadingRenderingController,
	unsubscribeStore: () => void,
) {
	unsubscribeStore();
	if (controller.frame !== null && controller.ownerWindow) {
		controller.ownerWindow.cancelAnimationFrame(controller.frame);
	}
	releaseAttachedCollapsedHeadingRenderer(controller);
}

function attachCollapsedHeadingController(options: {
	attachController: () => void;
	controller: CollapsedHeadingRenderingController;
	editor: TolariaBlockNoteEditor;
	store: CollapsedHeadingStore;
}) {
	const { attachController, controller, editor, store } = options;
	controller.frame = null;

	if (store.collapsedHeadingIds.size === 0) {
		releaseAttachedCollapsedHeadingRenderer(controller);
		return;
	}

	const editorElement = editorBlockElement(editor);
	if (!editorElement) {
		scheduleCollapsedHeadingController(controller, attachController);
		return;
	}

	controller.attachedEditorElement = editorElement;
	ensureCollapsedHeadingRenderer(editor, editorElement);
}

export function toggleCollapsedHeading(
	editor: TolariaBlockNoteEditor,
	headingId: string,
	editorElement?: HTMLElement,
) {
	const store = collapsedHeadingStore(editor);
	store.collapsedHeadingIds = toggledCollapsedHeadingIds(
		store.collapsedHeadingIds,
		headingId,
	);
	applyCollapsedHeadingToggleRendering({ editor, editorElement, store });
	store.emit();
}

export function useCollapsedHeadingRendering(editor: TolariaBlockNoteEditor) {
	useLayoutEffect(() => {
		const store = collapsedHeadingStore(editor);
		const controller: CollapsedHeadingRenderingController = {
			attachedEditorElement: null,
			frame: null,
			ownerWindow: typeof window === "undefined" ? undefined : window,
		};
		const attachController = () => {
			attachCollapsedHeadingController({
				attachController,
				controller,
				editor,
				store,
			});
		};
		const scheduleAttachController = () => {
			scheduleCollapsedHeadingController(controller, attachController);
		};
		const unsubscribeStore = store.subscribe(scheduleAttachController);

		attachController();

		return () => {
			cleanupCollapsedHeadingController(controller, unsubscribeStore);
		};
	}, [editor]);
}
