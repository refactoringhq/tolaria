import { isWebBuild } from "../../utils/webBuild";

function canUseVerticalWheel(board: HTMLElement, target: EventTarget | null) {
	if (isWebBuild() || board.scrollWidth <= board.clientWidth) return false;
	if (!(target instanceof Element)) return false;
	const cards = target.closest("[data-virtuoso-scroller]");
	return !cards || cards.scrollHeight <= cards.clientHeight;
}

function horizontalWheelDelta(event: WheelEvent, board: HTMLElement) {
	const { deltaX, deltaY, deltaMode, shiftKey } = event;
	const unit = deltaMode === 2 ? board.clientWidth : deltaMode === 1 ? 16 : 1;
	if (Math.abs(deltaX) > Math.abs(deltaY)) return deltaX * unit;
	if (shiftKey) return (deltaX || deltaY) * unit;
	return canUseVerticalWheel(board, event.target) ? deltaY * unit : 0;
}

function handleBoardWheel(event: WheelEvent, board: HTMLElement) {
	if (event.ctrlKey || event.defaultPrevented) return;
	if (!event.cancelable) return;
	const delta = horizontalWheelDelta(event, board);
	if (!delta) return;
	// Route horizontal gestures around the independent vertical scrollers in each column.
	event.preventDefault();
	board.scrollLeft += delta;
}

export function listenForBoardWheel(board: HTMLElement) {
	const surface = board.parentElement;
	const wheel = (event: WheelEvent) => {
		if (event.clientY >= board.getBoundingClientRect().top)
			handleBoardWheel(event, board);
	};
	surface?.addEventListener("wheel", wheel, { passive: false });
	return () => surface?.removeEventListener("wheel", wheel);
}
