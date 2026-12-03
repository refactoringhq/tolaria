import type { SyncPhase } from "../syncLedgerModel";

type TimingSink = (label: string, value: string) => void;

export function createGitSyncTiming(
	now = () => performance.now(),
	sink: TimingSink = (label, value) => console.debug(label, value),
) {
	const started = now();
	let phaseStarted = started;
	let progressStarted = started;
	let currentPhase: SyncPhase | null = null;
	let currentProgress: string | null = null;
	const phases: Record<string, number> = {};
	const progress: Record<string, number> = {};

	function record(
		timings: Record<string, number>,
		key: string | null,
		since: number,
		at: number,
	) {
		if (key) timings[key] = (timings[key] ?? 0) + at - since;
	}

	return {
		phase(next: SyncPhase) {
			const at = now();
			record(phases, currentPhase, phaseStarted, at);
			currentPhase = next;
			phaseStarted = at;
		},
		progress(next: string) {
			const at = now();
			record(progress, currentProgress, progressStarted, at);
			currentProgress = next;
			progressStarted = at;
		},
		finish(outcome: string) {
			const at = now();
			record(phases, currentPhase, phaseStarted, at);
			record(progress, currentProgress, progressStarted, at);
			sink(
				"[git-sync-timing]",
				JSON.stringify({
					outcome,
					totalMs: Math.round(at - started),
					phasesMs: roundTimings(phases),
					gitProgressMs: roundTimings(progress),
				}),
			);
		},
	};
}

function roundTimings(timings: Record<string, number>) {
	return Object.fromEntries(
		Object.entries(timings).map(([name, value]) => [name, Math.round(value)]),
	);
}
