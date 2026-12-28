/** Something remembered is on screen already, so the first question waits for the note list. */
export const AFTER_STARTUP_MS = 1_500;
const AGAIN_AFTER_MS = 60_000;

/** Calls back whenever the person comes back to this tab. Answers how to stop. */
export function onReturn(back: () => void): () => void {
	const look = () => {
		if (document.visibilityState === "visible") back();
	};
	window.addEventListener("focus", look);
	document.addEventListener("visibilitychange", look);
	return () => {
		window.removeEventListener("focus", look);
		document.removeEventListener("visibilitychange", look);
	};
}

/**
 * Asks once after `delay`, and again when the person comes back to this tab, at most once a
 * minute. Answers how to stop.
 */
export function keepFresh(ask: () => void, delay: number): () => void {
	let askedAt = Date.now();
	const now = () => {
		askedAt = Date.now();
		ask();
	};
	const first = window.setTimeout(now, delay);
	const stop = onReturn(() => {
		if (Date.now() - askedAt >= AGAIN_AFTER_MS) now();
	});
	return () => {
		window.clearTimeout(first);
		stop();
	};
}

/** Where nothing can be asked, nothing has to be stopped either. */
export function askNothing(): () => void {
	return () => undefined;
}

/**
 * The listeners of a module's state. `start` runs with the first of them, and what it answers
 * with the last, so nothing is asked while no part of the app shows it.
 */
export function listenersOf(start: () => () => void) {
	const listeners = new Set<() => void>();
	let stop: (() => void) | null = null;
	const leave = (listener: () => void) => {
		listeners.delete(listener);
		if (listeners.size > 0) return;
		stop?.();
		stop = null;
	};
	return {
		notify: () => {
			for (const listener of listeners) listener();
		},
		subscribe: (listener: () => void) => {
			listeners.add(listener);
			stop ??= start();
			return () => leave(listener);
		},
	};
}
