import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import type { StackMeasure } from "./calendarLanes";

const UNMEASURED: StackMeasure = { available: 0, heights: new Map() };
const ZOOM_EVENT = "laputa-zoom-change";
/**
 * Chromium rounds a box's size from its fractional position, so at a fractional display scale a card reads
 * 1px taller or shorter as it moves down its day. A change this small never re-fits the row (TOL-703).
 */
const SNAP_JITTER_PX = 1;
/** A row that still changes its fit after this many passes before the next frame is not settling (TOL-703). */
const MAX_REFITS_PER_FRAME = 12;

/** Every card in the row, shown or measured-only, carries its note's `data-path`. */
function readCards(container: HTMLElement): StackMeasure {
	const heights = new Map<string, number>();
	for (const card of container.querySelectorAll<HTMLElement>("[data-path]")) {
		heights.set(card.dataset.path ?? "", card.offsetHeight);
	}
	return { available: container.clientHeight, heights };
}

function nearlyEqual(left: number, right: number | undefined): boolean {
	return right !== undefined && Math.abs(left - right) <= SNAP_JITTER_PX;
}

function sameMeasure(left: StackMeasure, right: StackMeasure): boolean {
	return (
		nearlyEqual(left.available, right.available) &&
		left.heights.size === right.heights.size &&
		[...left.heights].every(([path, height]) =>
			nearlyEqual(height, right.heights.get(path)),
		)
	);
}

/** Counts re-fits until the next frame, so a fit that never settles stops instead of looping React. */
function useRefitBudget() {
	const refits = useRef(0);
	const frame = useRef<number | null>(null);
	useEffect(
		() => () => {
			if (frame.current !== null) cancelAnimationFrame(frame.current);
		},
		[],
	);
	return useCallback(() => {
		frame.current ??= requestAnimationFrame(() => {
			refits.current = 0;
			frame.current = null;
		});
		refits.current += 1;
		return refits.current <= MAX_REFITS_PER_FRAME;
	}, []);
}

/**
 * Measures after every render, before paint, so a row never flashes with a guessed fit, and again when the
 * row resizes (window resize, zoom) or the app zoom changes. Sub-pixel rounding and a fit that never settles
 * are ignored, so a row cannot loop React into "Maximum update depth exceeded" (TOL-703).
 */
export function useLaneMeasure() {
	const ref = useRef<HTMLDivElement | null>(null);
	const [measure, setMeasure] = useState<StackMeasure>(UNMEASURED);
	const latest = useRef(measure);
	const takeRefit = useRefitBudget();
	const remeasure = useCallback(() => {
		const container = ref.current;
		if (!container) return;
		const next = readCards(container);
		if (sameMeasure(latest.current, next) || !takeRefit()) return;
		latest.current = next;
		setMeasure(next);
	}, [takeRefit]);
	useLayoutEffect(remeasure);
	useEffect(() => {
		const container = ref.current;
		const onZoom = () => requestAnimationFrame(remeasure);
		window.addEventListener(ZOOM_EVENT, onZoom);
		const observer =
			typeof ResizeObserver === "undefined"
				? null
				: new ResizeObserver(remeasure);
		if (container) observer?.observe(container);
		return () => {
			window.removeEventListener(ZOOM_EVENT, onZoom);
			observer?.disconnect();
		};
	}, [remeasure]);
	return [ref, measure] as const;
}
