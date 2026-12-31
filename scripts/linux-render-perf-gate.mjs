// Pure logic for the Linux render latency gate (TOL-512): sample statistics, budget and
// regression evaluation, baseline selection and the printed report. The process control
// lives in linux-render-perf-app.mjs so this file stays deterministic and unit-tested.
import {
	aggregateSamples,
	percentile,
} from "./editor-performance-statistics.mjs";

export const CPU_PAINT_ENV = Object.freeze({
	WEBKIT_DISABLE_COMPOSITING_MODE: "1",
	WEBKIT_DISABLE_DMABUF_RENDERER: "1",
});

export const ACCELERATED_ENV = Object.freeze({
	WEBKIT_DISABLE_COMPOSITING_MODE: "0",
	WEBKIT_DISABLE_DMABUF_RENDERER: "0",
});

// A main-thread task over 50 ms is a long task, as in the Long Tasks API that `pnpm perf`
// and `pnpm bench:web` read in Chromium (TOL-541).
export const LONG_TASK_MS = 50;

const roundMs = (value) => Math.round(value * 10) / 10;
const roundOrNull = (value) => (value === null ? null : roundMs(value));

export function summarizeSamples(samples) {
	const { median, p90 } = aggregateSamples(samples);
	const sorted = [...samples].sort((left, right) => left - right);
	return {
		count: samples.length,
		median: roundOrNull(median),
		p90: roundOrNull(p90),
		p95: roundOrNull(percentile(sorted, 0.95)),
	};
}

// WebKitGTK has no Long Tasks API. The typing probe records, for each measured key, the gaps
// between the callbacks it already needs for the key-to-second-frame time: keydown to its
// handler, handler to the first frame and first to second frame. A gap over LONG_TASK_MS means
// the main thread could not run the next callback for that long, so it counts as one long
// task. Nothing extra runs in the page while keys are typed (TOL-541).
export function summarizeKeyLongTasks(keyGaps) {
	const over = keyGaps
		.flat()
		.map(Math.round)
		.filter((gap) => gap > LONG_TASK_MS);
	return {
		count: over.length,
		maxMs: over.length ? Math.max(...over) : 0,
		totalMs: over.reduce((sum, gap) => sum + gap, 0),
	};
}

// Frame intervals while the view is scrolling: an interval counts when a scroll event fired in
// the frame it starts, so idle frames between wheel bursts do not dilute the result.
export function scrollFrameIntervals({ frames, scrolls }) {
	return frames.slice(1).flatMap((time, index) => {
		const previous = frames.at(index);
		const active = scrolls.some(
			(scroll) => scroll >= previous && scroll < time,
		);
		return active ? [time - previous] : [];
	});
}

function regressionFailure({ current, previous, regression }) {
	if (typeof previous !== "number") return null;
	const limit = Math.max(
		previous * regression.ratio,
		previous + regression.minDeltaMs,
	);
	if (current <= limit) return null;
	return { limit: roundMs(limit), previous, reason: "regressed-vs-main" };
}

// Reads a key the report or budgets file defines, never an inherited property.
const own = (record, key) => new Map(Object.entries(record ?? {})).get(key);
export const metricOf = ({ scenarios, scenarioName, metricName }) =>
	own(own(scenarios, scenarioName)?.metrics, metricName);

// A typing budget may also cap the long tasks counted while its keys were typed (TOL-541).
function budgetFailures({ summary, budget, longTasks }) {
	const checks = [
		{ max: budget.maxMedianMs, stat: "median", value: summary.median },
		{ max: budget.maxP90Ms, stat: "p90", value: summary.p90 },
		{ max: budget.maxP95Ms, stat: "p95", value: summary.p95 },
		{ max: budget.maxLongTasks, stat: "long-tasks", value: longTasks?.count },
	];
	return checks
		.filter(({ max, value }) => typeof max === "number" && value > max)
		.map(({ max, stat, value }) => ({
			limit: max,
			reason: `${stat}-over-budget`,
			stat,
			value,
		}));
}

function isMeasured({ summary, budget, longTasks }) {
	if (typeof budget.maxP95Ms === "number" && !Number.isFinite(summary?.p95))
		return false;
	if (typeof summary?.median !== "number" || summary.count < budget.minSamples)
		return false;
	return (
		typeof budget.maxLongTasks !== "number" ||
		typeof longTasks?.count === "number"
	);
}

function missingResult(scenarioName, metricName, reason) {
	return { blocking: true, metricName, reason, scenarioName };
}

// Each attempt measures main and the candidate back to back, so one host-load burst slows both
// builds of that attempt. Comparing the fastest candidate attempt with the fastest main attempt
// pairs numbers from different moments: on a runner with load 15-30 one quiet main launch made
// unchanged code look twice as slow (TOL-575, 2026-12-15). A rise blocks only when the candidate
// rose in every attempt that measured both builds; a real regression is slow in every attempt.
// The limit (ratio and minDeltaMs) is the same in every attempt.
function pairedRegressionFailure({ pairs, previous, current, regression }) {
	if (!pairs?.length)
		return regressionFailure({ current, previous, regression });
	const checked = pairs.map((pair) => ({
		failure: regressionFailure({
			current: pair.current,
			previous: pair.previous,
			regression,
		}),
		pair,
	}));
	if (checked.some(({ failure }) => failure === null)) return null;
	const [mildest] = checked.sort(
		(left, right) =>
			left.pair.current / left.failure.limit -
			right.pair.current / right.failure.limit,
	);
	return {
		...mildest.failure,
		attempts: pairs.length,
		value: mildest.pair.current,
	};
}

function attemptPairs({ pairs, scenarioName, metricName }) {
	return (pairs ?? []).flatMap((pair) => {
		const current = metricOf({
			metricName,
			scenarioName,
			scenarios: pair.scenarios,
		})?.median;
		const previous = metricOf({
			metricName,
			scenarioName,
			scenarios: pair.main,
		})?.median;
		return typeof current === "number" && typeof previous === "number"
			? [{ current, previous }]
			: [];
	});
}

function evaluateMetric({
	scenarioName,
	metricName,
	summary,
	longTasks,
	budget,
	baselineSummary,
	regression,
	pairs,
}) {
	if (!budget)
		return [missingResult(scenarioName, metricName, "missing-budget")];
	if (!isMeasured({ budget, longTasks, summary })) {
		return [missingResult(scenarioName, metricName, "missing-measurement")];
	}
	const absolute = budgetFailures({ budget, longTasks, summary }).map(
		(failure) => ({
			...failure,
			blocking: budget.absoluteGate === "enforced",
			metricName,
			scenarioName,
		}),
	);
	// A single-sample metric (the open stall) is too noisy to compare with main; its budget alone gates it.
	const previous =
		budget.compareToMain === false ? undefined : baselineSummary?.median;
	const regressed =
		typeof previous === "number"
			? pairedRegressionFailure({
					current: summary.median,
					pairs,
					previous,
					regression,
				})
			: null;
	const relative = regressed
		? [
				{
					value: summary.median,
					...regressed,
					blocking: true,
					metricName,
					scenarioName,
				},
			]
		: [];
	return [...absolute, ...relative];
}

function scenarioMetrics(budgets, scenarioName) {
	return Object.entries(own(budgets.scenarios, scenarioName)?.metrics ?? {});
}

function relativeMetricFindings({ budget, metricName, report, scenarioName }) {
	if (!budget?.relativeToScenario || typeof budget.maxRatio !== "number")
		return [];
	const current = metricOf({
		metricName,
		scenarioName,
		scenarios: report.scenarios,
	});
	const reference = metricOf({
		metricName,
		scenarioName: budget.relativeToScenario,
		scenarios: report.scenarios,
	});
	if (
		typeof current?.median !== "number" ||
		typeof reference?.median !== "number"
	) {
		return [
			{
				blocking: true,
				metricName,
				reason: "missing-relative-measurement",
				scenarioName,
			},
		];
	}
	if (current.median <= reference.median * budget.maxRatio) return [];
	return [
		{
			blocking: true,
			limit: roundMs(reference.median * budget.maxRatio),
			maxRatio: budget.maxRatio,
			metricName,
			previous: reference.median,
			reason: "relative-budget-exceeded",
			reference: budget.relativeToScenario,
			scenarioName,
			value: current.median,
		},
	];
}

// pairs (optional): one { main, scenarios } entry per attempt, the two builds measured back to
// back in that attempt. Without it the fastest attempts in baseline and report are compared.
export function evaluateReport({ report, budgets, baseline, pairs }) {
	const findings = Object.keys(budgets.scenarios)
		.filter((scenarioName) => report.requestedScenarios.includes(scenarioName))
		.flatMap((scenarioName) =>
			scenarioMetrics(budgets, scenarioName).flatMap(([metricName, budget]) =>
				evaluateMetric({
					baselineSummary: metricOf({
						metricName,
						scenarioName,
						scenarios: baseline?.scenarios,
					}),
					budget,
					longTasks: own(report.scenarios, scenarioName)?.longTasks,
					metricName,
					pairs: baseline
						? attemptPairs({ metricName, pairs, scenarioName })
						: [],
					regression: budgets.regression,
					scenarioName,
					summary: metricOf({
						metricName,
						scenarioName,
						scenarios: report.scenarios,
					}),
				}),
			),
		);
	return findings.concat(
		report.requestedScenarios.flatMap((scenarioName) =>
			scenarioMetrics(budgets, scenarioName).flatMap(([metricName, budget]) =>
				relativeMetricFindings({ budget, metricName, report, scenarioName }),
			),
		),
	);
}

export function blockingFindings(findings) {
	return findings.filter((finding) => finding.blocking);
}

// A shared or busy host adds noise but never makes the app faster, so a re-measured
// scenario keeps the fastest attempt of each metric; a real regression is slow in every
// attempt. The scenario's other facts (long tasks) come from the attempt with the faster
// first metric, the one the gate reads first.
const medianOf = (metric) => metric?.median ?? Infinity;

function fasterMetrics(kept, next) {
	const names = new Set([...Object.keys(kept), ...Object.keys(next)]);
	return Object.fromEntries(
		[...names].map((name) => {
			const keptMetric = own(kept, name);
			const nextMetric = own(next, name);
			return [
				name,
				medianOf(nextMetric) < medianOf(keptMetric) ? nextMetric : keptMetric,
			];
		}),
	);
}

function fasterScenario(kept, next) {
	if (!kept) return next;
	const [firstName] = Object.keys(next.metrics);
	const base =
		medianOf(own(next.metrics, firstName)) <=
		medianOf(own(kept.metrics, firstName))
			? next
			: kept;
	return { ...base, metrics: fasterMetrics(kept.metrics, next.metrics) };
}

// TOL-689: the folded p95 and the ratio to the open note describe one attempt.
// A lower median alone must neither discard a passing retry nor split that pair.
function selectFoldLaunch({ budgets, folded, open, previous, next }) {
	const passes = (scenarios) => {
		const report = { requestedScenarios: [open, folded], scenarios };
		return blockingFindings(evaluateReport({ budgets, report })).length === 0;
	};
	const nextPasses = passes(next);
	if (nextPasses !== passes(previous)) return nextPasses ? next : previous;
	const median = (scenarios) =>
		medianOf(
			metricOf({
				scenarios,
				scenarioName: folded,
				metricName: "keyToSecondFrameMs",
			}),
		);
	return median(next) < median(previous) ? next : previous;
}

function keepFoldLaunches({ budgets, merged, previous, next }) {
	for (const folded of Object.keys(next).filter((name) =>
		name.startsWith("typing-fold-folded-"),
	)) {
		const open = metricOf({
			scenarios: budgets.scenarios,
			scenarioName: folded,
			metricName: "keyToSecondFrameMs",
		})?.relativeToScenario;
		if (!open) continue;
		const selected = selectFoldLaunch({
			budgets,
			folded,
			open,
			previous,
			next,
		});
		for (const name of [open, folded]) {
			merged.set(name, {
				...own(selected, name),
				attempts: merged.get(name)?.attempts,
			});
		}
	}
}

export function fastestAttempt(previous, next, budgets) {
	const merged = new Map(Object.entries(previous));
	for (const [scenarioName, scenario] of Object.entries(next)) {
		const kept = merged.get(scenarioName);
		const attempts = (kept?.attempts ?? 1) + 1;
		merged.set(scenarioName, { ...fasterScenario(kept, scenario), attempts });
	}
	if (budgets) keepFoldLaunches({ budgets, merged, previous, next });
	return Object.fromEntries(merged);
}

// The paths whose changes can move typing or scrolling in the desktop app, matching the
// CircleCI linux-render-perf job's skip_unless_changed paths (plus the hook that runs it).
const RENDER_INPUTS =
	/^(src\/|src-tauri\/|public\/|index\.html|vite\.config\.ts|tsconfig|package\.json|pnpm-lock\.yaml|demo-vault-v2\/|scripts\/linux-render-perf|\.linux-render-perf-budgets\.json|\.husky\/pre-push)/;

export function touchesRenderInputs(changedPaths) {
	return changedPaths.some((changedPath) => RENDER_INPUTS.test(changedPath));
}

// A comparison stays together for retries, but each side starts with the same
// pristine paragraph. Otherwise the second run inherits 57 keys and pending saves.
async function measureBuild({ binary, label, launch, measure }) {
	if (!launch.isolateSteps) return measure({ binary, label, launch });
	const results = {};
	for (const step of launch.steps) {
		const isolated = { ...launch, name: step[1], steps: [step] };
		Object.assign(results, await measure({ binary, label, launch: isolated }));
	}
	return results;
}

async function measureMain({ binaries, launch, measure, measured }) {
	if (!binaries.main || measured.mainError) return;
	try {
		Object.assign(
			measured.main,
			await measureBuild({
				measure,
				binary: binaries.main,
				label: "main",
				launch,
			}),
		);
	} catch (error) {
		measured.mainError = error.message;
		measured.main = {};
	}
}

async function measureCandidate({ binaries, launch, measure, measured }) {
	Object.assign(
		measured.scenarios,
		await measureBuild({
			measure,
			binary: binaries.candidate,
			label: "candidate",
			launch,
		}),
	);
}

// Main and the candidate alternate launch by launch so both see the same host load, and the
// build that starts first flips with every launch and every attempt (round): on a busy host
// the second app of a pair can be slower, and that must not always be the candidate (TOL-541).
// A main build that no longer starts, or no longer fits the candidate's script (a renamed test
// id, a new host image), must not lock the gate: its launches stop, its partial numbers are
// dropped and the run checks the budgets alone, then records the candidate as the next baseline.
export async function measureAlternating({
	binaries,
	launches,
	measure,
	round = 0,
}) {
	const measured = { main: {}, mainError: null, scenarios: {} };
	for (const [index, launch] of launches.entries()) {
		const pair = { binaries, launch, measure, measured };
		const order =
			(index + round) % 2 === 0
				? [measureMain, measureCandidate]
				: [measureCandidate, measureMain];
		for (const step of order) await step(pair);
	}
	return measured;
}

export function scenariosToRemeasure(findings) {
	return [
		...new Set(
			blockingFindings(findings).map((finding) => finding.scenarioName),
		),
	];
}

// Candidates are builds recorded by earlier passing runs. The baseline is the newest one
// already on main (an ancestor of the baseline ref), never HEAD itself.
export function selectBaseline({ candidates, headSha, isOnMain }) {
	return (
		candidates
			.filter(
				(candidate) => candidate.sha !== headSha && isOnMain(candidate.sha),
			)
			.sort((left, right) => right.depth - left.depth)
			.at(0) ?? null
	);
}

export function staleCandidates(candidates, keep) {
	return [...candidates]
		.sort((left, right) => right.depth - left.depth)
		.slice(keep);
}
