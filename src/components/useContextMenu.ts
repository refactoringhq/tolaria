import {
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { ContextMenuPoint } from "./contextMenuPosition";

export interface ContextMenuState<T> {
	target: T;
	pos: ContextMenuPoint;
}

interface PointerMenuEvent {
	clientX: number;
	clientY: number;
	preventDefault?: () => void;
	stopPropagation?: () => void;
}

export function useOutsideClick<T extends HTMLElement>(
	ref: RefObject<T | null>,
	isOpen: boolean,
	onClose: () => void,
) {
	useEffect(() => {
		if (!isOpen) return;
		const handler = (event: MouseEvent) => {
			if (ref.current && !ref.current.contains(event.target as Node)) onClose();
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [ref, isOpen, onClose]);
}

function useEscapeKey(isOpen: boolean, onClose: () => void) {
	useEffect(() => {
		if (!isOpen) return;
		const handler = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose();
		};
		document.addEventListener("keydown", handler);
		return () => document.removeEventListener("keydown", handler);
	}, [isOpen, onClose]);
}

/**
 * Owns a desktop right-click menu: its target, point and ref, and closing it
 * on an outside click or Escape. Render the menu with `ContextMenu`.
 */
export function useContextMenu<T>() {
	const [contextMenu, setContextMenu] = useState<ContextMenuState<T> | null>(
		null,
	);
	const contextMenuRef = useRef<HTMLDivElement>(null);
	const closeContextMenu = useCallback(() => setContextMenu(null), []);
	useOutsideClick(contextMenuRef, !!contextMenu, closeContextMenu);
	useEscapeKey(!!contextMenu, closeContextMenu);

	const openContextMenuAt = useCallback((target: T, pos: ContextMenuPoint) => {
		setContextMenu({ target, pos });
	}, []);

	const openContextMenuFromPointer = useCallback(
		(target: T, event: PointerMenuEvent) => {
			event.preventDefault?.();
			event.stopPropagation?.();
			openContextMenuAt(target, { x: event.clientX, y: event.clientY });
		},
		[openContextMenuAt],
	);

	return {
		closeContextMenu,
		contextMenu,
		contextMenuRef,
		openContextMenuAt,
		openContextMenuFromPointer,
	};
}
