/** Storage that never answers must not hold the page up. */
const PATIENCE_MS = 5_000;

/** What the browser's storage answers, or `otherwise` once it has taken too long. */
export function inTime<T>(answer: Promise<T>, otherwise: T): Promise<T> {
	let timer = 0;
	const late = new Promise<T>((resolve) => {
		timer = window.setTimeout(resolve, PATIENCE_MS, otherwise);
	});
	return Promise.race([answer, late]).finally(() => window.clearTimeout(timer));
}
