import type { VaultEntry } from "../types";
import { isMac } from "../utils/platform";

interface ItemIndex {
	entryByPath: Map<string, VaultEntry>;
	indexByPath: Map<string, number>;
}

const itemIndexCache = new WeakMap<VaultEntry[], ItemIndex>();

function buildItemIndex(items: VaultEntry[]): ItemIndex {
	const entryByPath = new Map<string, VaultEntry>();
	const indexByPath = new Map<string, number>();

	for (const [index, entry] of items.entries()) {
		entryByPath.set(entry.path, entry);
		indexByPath.set(entry.path, index);
	}

	return { entryByPath, indexByPath };
}

export function getItemIndex(items: VaultEntry[]): ItemIndex {
	const cached = itemIndexCache.get(items);
	if (cached) return cached;

	const nextIndex = buildItemIndex(items);
	itemIndexCache.set(items, nextIndex);
	return nextIndex;
}

export function resolveHighlightedPath(
	items: VaultEntry[],
	selectedNotePath: string | null,
): string | null {
	if (items.length === 0) return null;
	if (!selectedNotePath) return items[0].path;

	return getItemIndex(items).entryByPath.has(selectedNotePath)
		? selectedNotePath
		: items[0].path;
}

export function isListActive(container: HTMLDivElement | null): boolean {
	if (!container) return false;
	const activeElement = document.activeElement;
	return activeElement instanceof Node && container.contains(activeElement);
}

export function isPanelActive(panel: HTMLDivElement | null): boolean {
	if (!panel) return false;
	const activeElement = document.activeElement;
	return activeElement instanceof Node && panel.contains(activeElement);
}

export function isEditableElement(element: Element | null): boolean {
	if (!element) return false;
	if (element instanceof HTMLInputElement) return true;
	if (element instanceof HTMLTextAreaElement) return true;
	if (element instanceof HTMLSelectElement) return true;
	if (!(element instanceof HTMLElement)) return false;
	return (
		element.isContentEditable || !!element.closest('[contenteditable="true"]')
	);
}

export function isInteractiveElement(element: Element | null): boolean {
	if (!element) return false;
	if (isEditableElement(element)) return true;
	return (
		element.tagName === "BUTTON" ||
		element.tagName === "A" ||
		element.getAttribute("role") === "button"
	);
}

export function isNestedInteractiveTarget(
	target: EventTarget | null,
	currentTarget: EventTarget | null,
): boolean {
	return (
		target instanceof Element &&
		currentTarget instanceof Element &&
		target !== currentTarget &&
		currentTarget.contains(target) &&
		isInteractiveElement(target)
	);
}

export function resolveCurrentIndex(
	items: VaultEntry[],
	highlightedPath: string | null,
	selectedNotePath: string | null,
): number {
	const activePath = highlightedPath ?? selectedNotePath;
	if (!activePath) return -1;
	return getItemIndex(items).indexByPath.get(activePath) ?? -1;
}

export function moveHighlightIndex(
	previousIndex: number,
	direction: 1 | -1,
	itemCount: number,
): number {
	if (itemCount === 0) return -1;
	if (previousIndex < 0) return direction === 1 ? 0 : itemCount - 1;

	const currentIndex = Math.min(previousIndex, itemCount - 1);
	const nextIndex = currentIndex + direction;
	if (nextIndex < 0 || nextIndex >= itemCount) return previousIndex;
	return nextIndex;
}

export function resolveHighlightedEntry(
	items: VaultEntry[],
	highlightedPath: string | null,
): VaultEntry | undefined {
	if (!highlightedPath) return undefined;
	return getItemIndex(items).entryByPath.get(highlightedPath);
}

export function usesPlatformCommandModifier(
	event: Pick<KeyboardEvent, "metaKey" | "ctrlKey">,
): boolean {
	return isMac()
		? event.metaKey && !event.ctrlKey
		: event.ctrlKey && !event.metaKey;
}

function hasCommandLikeModifier(
	event: Pick<KeyboardEvent, "metaKey" | "ctrlKey">,
): boolean {
	return event.metaKey || event.ctrlKey;
}

export function isToggleSearchShortcut(
	event: Pick<
		KeyboardEvent,
		"key" | "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
	>,
): boolean {
	if (!usesPlatformCommandModifier(event)) return false;
	if (event.altKey) return false;
	if (event.shiftKey) return false;
	return event.code === "KeyF" || event.key.toLowerCase() === "f";
}

export function isNeighborhoodKey(
	event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">,
): boolean {
	return (
		event.key === "Enter" && usesPlatformCommandModifier(event) && !event.altKey
	);
}

export function shouldIgnoreListKeyboardEvent(
	event: Pick<KeyboardEvent, "metaKey" | "ctrlKey" | "altKey">,
): boolean {
	return hasCommandLikeModifier(event) || event.altKey;
}
