import { useEffect, useState } from "react";

/** Something fetched for the screen: still coming, there, or failed. */
export type Loaded<T> =
	| { status: "loading" }
	| { status: "ready"; value: T }
	| { status: "failed" };

const LOADING = { status: "loading" } as const;
export const LOAD_FAILED = { status: "failed" } as const;

/**
 * Runs `load` whenever it or `revision` changes and keeps only the answer of the latest run.
 * While a newer run is on its way, the previous answer stays: a reload does not blank the screen.
 */
export function useLoaded<T>(
	load: (() => Promise<T>) | null,
	revision: number,
): Loaded<T> | null {
	const [state, setState] = useState<{
		load: typeof load;
		loaded: Loaded<T>;
	} | null>(null);
	useEffect(() => {
		if (!load) return;
		let current = true;
		const settle = (loaded: Loaded<T>) => {
			if (current) setState({ load, loaded });
		};
		load().then(
			(value) => settle({ status: "ready", value }),
			() => settle(LOAD_FAILED),
		);
		return () => {
			current = false;
		};
	}, [load, revision]);
	if (!load) return null;
	return state?.load === load ? state.loaded : LOADING;
}
