// Code-block, long-note and folded-note typing cases of the Linux render latency gate (TOL-541,
// ADR 0331; TOL-689, ADR 0361).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import {
	CODE_BLOCK_CASES,
	CODE_BLOCK_LINE_COUNT,
	codeBlockScenario,
	FOLD_NOTE_CASES,
	foldNoteScenario,
} from "./linux-render-perf-fixture.mjs";
import {
	blockingFindings,
	evaluateReport,
	fastestAttempt,
} from "./linux-render-perf-gate.mjs";
import { TYPING_PROBE } from "./linux-render-perf-probes.mjs";
import { renderMarkdown } from "./linux-render-perf-report.mjs";

const budgetsFile = createRequire(import.meta.url)(
	"../.linux-render-perf-budgets.json",
);

const host = {
	cpuModel: "Test CPU",
	display: "Xvfb",
	gpu: "none",
	kernel: "6.8",
	loadAverage: "1.0",
	logicalCpus: 8,
	wayland: "no",
	webkitVersion: "2.52.6",
};

function scenario(metrics) {
	return {
		env: { WEBKIT_DISABLE_COMPOSITING_MODE: "1" },
		metrics,
		scale: 1,
		window: "1920x1080",
	};
}

const CODE_SCENARIO = "typing-code-pine-710-1920x1080";

const codeBudgets = {
	regression: { minDeltaMs: 8, ratio: 1.25 },
	scenarios: {
		[CODE_SCENARIO]: {
			metrics: {
				keyToSecondFrameMs: {
					absoluteGate: "enforced",
					maxLongTasks: 10,
					maxMedianMs: 60,
					maxP95Ms: 90,
					maxRatio: 2,
					minSamples: 49,
					relativeToScenario: "typing-1920x1080",
				},
			},
		},
		"typing-1920x1080": {
			metrics: {
				keyToSecondFrameMs: {
					absoluteGate: "report-only",
					maxMedianMs: 50,
					minSamples: 40,
				},
			},
		},
	},
};

function codeReport({
	code = 40,
	codeP95 = 60,
	codeLongTasks = 1,
	normal = 30,
	sha = "head",
} = {}) {
	const typing = (median, p95, longTasks = 1) => ({
		...scenario({ keyToSecondFrameMs: { count: 49, median, p90: p95, p95 } }),
		longTasks:
			longTasks === null
				? undefined
				: { count: longTasks, maxMs: 70, totalMs: 70 * longTasks },
	});
	return {
		host,
		requestedScenarios: ["typing-1920x1080", CODE_SCENARIO],
		scenarios: {
			[CODE_SCENARIO]: typing(code, codeP95, codeLongTasks),
			"typing-1920x1080": typing(normal, normal + 5),
		},
		sha,
	};
}

const blockingReasons = ({ baseline = null, report: measured }) =>
	blockingFindings(
		evaluateReport({ baseline, budgets: codeBudgets, report: measured }),
	).map((finding) => finding.reason);

test("a code-block note within its p50 and p95 budgets and 2x the normal note passes", () => {
	assert.deepEqual(blockingReasons({ report: codeReport() }), []);
});

test("a code-block p50 or p95 over its budget blocks", () => {
	assert.deepEqual(blockingReasons({ report: codeReport({ code: 61 }) }), [
		"median-over-budget",
		"relative-budget-exceeded",
	]);
	assert.deepEqual(blockingReasons({ report: codeReport({ codeP95: 91 }) }), [
		"p95-over-budget",
	]);
});

test("more long tasks than a code-block budget allows blocks, and the report counts them", () => {
	assert.deepEqual(
		blockingReasons({ report: codeReport({ codeLongTasks: 10 }) }),
		[],
	);
	const measured = codeReport({ codeLongTasks: 11 });
	const findings = evaluateReport({
		baseline: null,
		budgets: codeBudgets,
		report: measured,
	});
	assert.deepEqual(
		blockingFindings(findings).map((finding) => [
			finding.reason,
			finding.value,
			finding.limit,
		]),
		[["long-tasks-over-budget", 11, 10]],
	);
	assert.match(
		renderMarkdown({ baseline: null, findings, report: measured }),
		/FAIL: typing-code-pine-710-1920x1080 keyToSecondFrameMs has 11 long tasks over 50 ms, over the budget of 10/,
	);
});

test("a code-block case with a long-task budget fails closed when its long tasks were not counted", () => {
	assert.deepEqual(
		blockingReasons({ report: codeReport({ codeLongTasks: null }) }),
		["missing-measurement"],
	);
});

test("the report says how far over 2x the normal-note p50 a code-block p50 is", () => {
	const measured = codeReport({ code: 50, normal: 24 });
	const findings = evaluateReport({
		baseline: null,
		budgets: codeBudgets,
		report: measured,
	});
	assert.deepEqual(
		blockingFindings(findings).map((finding) => finding.limit),
		[48],
	);
	assert.match(
		renderMarkdown({ baseline: null, findings, report: measured }),
		/FAIL: typing-code-pine-710-1920x1080 keyToSecondFrameMs median 50 ms is over 2x the typing-1920x1080 median 24 ms \(limit 48 ms\)/,
	);
});

test("a code-block rise versus the newest main build blocks, as for the other scenarios", () => {
	assert.deepEqual(
		blockingReasons({
			baseline: codeReport({ code: 30, sha: "main" }),
			report: codeReport({ code: 45 }),
		}),
		["regressed-vs-main"],
	);
});

test("the report shows p95 and the long-task count of each typing case", () => {
	const markdown = renderMarkdown({
		baseline: null,
		findings: [],
		report: codeReport(),
	});
	assert.match(
		markdown,
		/\| Median \| p90 \| p95 \| Samples \| Long tasks > 50 ms \|/,
	);
	assert.match(
		markdown,
		/\| typing-code-pine-710-1920x1080 \| 1920x1080 @1x \| keyToSecondFrameMs \| 40 ms \| 60 ms \| 60 ms \| 49 \| 1 \(max 70 ms\) \|/,
	);
});

test("a re-measured code-block case keeps the fastest attempt of each metric, so one noisy open does not stick", () => {
	const attempt = ({ typing, openStall, longTasks }) => ({
		[CODE_SCENARIO]: {
			...scenario({
				keyToSecondFrameMs: {
					count: 49,
					median: typing,
					p90: typing,
					p95: typing,
				},
				openStallMs: { count: 1, median: openStall, p90: openStall },
			}),
			longTasks: { count: longTasks, maxMs: 70, totalMs: 70 * longTasks },
		},
	});
	const first = attempt({ longTasks: 2, openStall: 581, typing: 40 });
	const second = attempt({ longTasks: 9, openStall: 190, typing: 52 });
	const merged = new Map(Object.entries(fastestAttempt(first, second))).get(
		CODE_SCENARIO,
	);
	assert.equal(merged.metrics.keyToSecondFrameMs.median, 40);
	assert.equal(merged.metrics.openStallMs.median, 190);
	assert.equal(merged.longTasks.count, 2);
	assert.equal(merged.attempts, 2);
});

const typingBudgetOf = (name) =>
	new Map(Object.entries(budgetsFile.scenarios)).get(name)?.metrics
		.keyToSecondFrameMs;
const isGatedLength = (codeBlockCase) =>
	(codeBlockCase.lines ?? CODE_BLOCK_LINE_COUNT) === CODE_BLOCK_LINE_COUNT;

test("every 710-line code-block case is gated on p50, p95, long tasks and 2x the normal note, never report-only", () => {
	const gated = CODE_BLOCK_CASES.filter(isGatedLength);
	assert.equal(gated.length, 3);
	for (const codeBlockCase of gated) {
		const name = codeBlockScenario(codeBlockCase);
		const budget = typingBudgetOf(name);
		assert.equal(budget?.absoluteGate, "enforced", name);
		assert.equal(typeof budget.maxMedianMs, "number", name);
		assert.equal(typeof budget.maxP95Ms, "number", name);
		assert.equal(typeof budget.maxLongTasks, "number", name);
		assert.equal(budget.relativeToScenario, "typing-1920x1080", name);
		assert.equal(budget.maxRatio, 2, name);
		assert.ok(budget.minSamples >= 49, name);
	}
});

test("the 100- and 1,500-line code-block cases and the long note are report-only until TOL-552 sets their thresholds", () => {
	const reportOnly = [
		...CODE_BLOCK_CASES.filter(
			(codeBlockCase) => !isGatedLength(codeBlockCase),
		).map(codeBlockScenario),
		"typing-long-note-1920x1080",
	];
	assert.equal(reportOnly.length, 3);
	const reports = reportOnly.map((name) => ({
		host,
		requestedScenarios: ["typing-1920x1080", name],
		scenarios: {
			[name]: {
				...scenario({
					keyToSecondFrameMs: { count: 49, median: 900, p90: 950, p95: 990 },
				}),
				longTasks: { count: 49, maxMs: 990, totalMs: 9000 },
			},
			"typing-1920x1080": scenario({
				keyToSecondFrameMs: { count: 49, median: 30, p90: 35, p95: 35 },
			}),
		},
		sha: "head",
	}));
	const baseline = (name) => ({
		scenarios: {
			[name]: scenario({
				keyToSecondFrameMs: { count: 49, median: 30, p90: 35, p95: 35 },
			}),
		},
	});
	for (const [index, name] of reportOnly.entries()) {
		const findings = evaluateReport({
			baseline: baseline(name),
			budgets: budgetsFile,
			report: reports.at(index),
		});
		assert.deepEqual(blockingFindings(findings), [], name);
		assert.ok(findings.length > 0, name);
	}
});

test("a code-block open stall is one sample per open, so it is held to its budget and never compared with main", () => {
	for (const codeBlockCase of CODE_BLOCK_CASES) {
		const name = codeBlockScenario(codeBlockCase);
		const stall = new Map(Object.entries(budgetsFile.scenarios)).get(name)
			?.metrics.openStallMs;
		if (!stall) continue;
		assert.equal(stall.compareToMain, false, name);
		assert.equal(stall.absoluteGate, "enforced", name);
	}
});

// A fake page for the typing probe: listeners, frames and a clock the test moves by hand.
function fakePage() {
	const listeners = new Map();
	const frames = [];
	const target = {
		addEventListener: (type, listener) => listeners.set(listener, type),
		removeEventListener: (_type, listener) => listeners.delete(listener),
	};
	const page = { document: { ...target }, now: 0, window: { ...target } };
	const noTimer = (kind) => () =>
		assert.fail(`the typing probe started ${kind}`);
	page.install = () =>
		new Function(
			"window",
			"document",
			"performance",
			"requestAnimationFrame",
			"setTimeout",
			"setInterval",
			TYPING_PROBE,
		)(
			page.window,
			page.document,
			{ now: () => page.now },
			(callback) => frames.push(callback),
			noTimer("a timeout"),
			noTimer("an interval"),
		);
	page.listenerTypes = () => [...listeners.values()].sort();
	page.keydown = (event) =>
		[...listeners].find(([, type]) => type === "keydown")[0](event);
	page.runFrame = (advanceMs) => {
		page.now += advanceMs;
		for (const callback of frames.splice(0)) callback();
	};
	return page;
}

test("the typing probe runs no timer, keeps one probe per page and records the gaps of each key", () => {
	const page = fakePage();
	page.install();
	page.install();
	// The second install removed the first probe's listeners.
	assert.deepEqual(page.listenerTypes(), ["input", "keydown"]);

	page.now = 104;
	page.keydown({ key: "a", timeStamp: 100 });
	page.keydown({ key: "Shift", timeStamp: 101 });
	page.runFrame(60);
	page.runFrame(16);
	const state = page.window.__tolariaRenderPerf;
	assert.deepEqual(state.gaps, [[4, 60, 16]]);
	assert.deepEqual(state.samples, [80]);
});

const foldReport = ({ blocks, folded, open }) => {
	const typing = (median) => ({
		...scenario({
			keyToSecondFrameMs: { count: 49, median, p90: median, p95: median },
		}),
		longTasks: { count: 0, maxMs: 0, totalMs: 0 },
	});
	const [openName, foldedName] = [false, true].map((isFolded) =>
		foldNoteScenario({ blocks }, isFolded),
	);
	return {
		host,
		requestedScenarios: [openName, foldedName],
		scenarios: { [foldedName]: typing(folded), [openName]: typing(open) },
		sha: "head",
	};
};

const foldFindings = (measured) =>
	blockingFindings(
		evaluateReport({
			baseline: null,
			budgets: budgetsFile,
			report: foldReport(measured),
		}),
	);

test("each folded long note is gated on p50, p95 and 1.5x the same note unfolded, which stays report-only (TOL-689)", () => {
	for (const foldNoteCase of FOLD_NOTE_CASES) {
		const folded = typingBudgetOf(foldNoteScenario(foldNoteCase, true));
		const open = typingBudgetOf(foldNoteScenario(foldNoteCase, false));
		assert.equal(folded?.absoluteGate, "enforced", foldNoteCase.title);
		assert.equal(typeof folded.maxMedianMs, "number", foldNoteCase.title);
		assert.equal(typeof folded.maxP95Ms, "number", foldNoteCase.title);
		assert.equal(
			folded.relativeToScenario,
			foldNoteScenario(foldNoteCase, false),
			foldNoteCase.title,
		);
		assert.equal(folded.maxRatio, 1.5, foldNoteCase.title);
		assert.ok(folded.minSamples >= 49, foldNoteCase.title);
		assert.equal(open?.absoluteGate, "report-only", foldNoteCase.title);
		assert.equal(open.compareToMain, false, foldNoteCase.title);
	}
});

test("the folded-note numbers measured before the TOL-689 fix fail the gate and the ones after it pass", () => {
	// Linux app, agent-claude: before the fix 489 / 69 ms at 1,000 blocks and 6,727 / 168 ms at
	// 2,500 (folded / unfolded); after it, the slowest of 13 repeats.
	assert.deepEqual(
		foldFindings({ blocks: 1000, folded: 489, open: 69 })
			.map((finding) => finding.reason)
			.sort(),
		["median-over-budget", "p95-over-budget", "relative-budget-exceeded"],
	);
	assert.ok(
		foldFindings({ blocks: 2500, folded: 6727, open: 168 }).some(
			(finding) => finding.reason === "relative-budget-exceeded",
		),
	);
	assert.deepEqual(foldFindings({ blocks: 1000, folded: 94, open: 76 }), []);
	assert.deepEqual(foldFindings({ blocks: 2500, folded: 194, open: 172 }), []);
});

test("a folded note slower than 1.5x the unfolded one blocks even within its absolute thresholds", () => {
	const [finding] = foldFindings({ blocks: 2500, folded: 200, open: 120 });
	assert.equal(finding.reason, "relative-budget-exceeded");
	assert.equal(finding.reference, "typing-fold-open-2500-1920x1080");
	assert.equal(finding.limit, 180);
});

function retryFold(first, second) {
	const report = foldReport({ blocks: 1000, ...first });
	const [open, folded] = report.requestedScenarios;
	const retry = foldReport({ blocks: 1000, ...second });
	const metric = (run, name) =>
		new Map(Object.entries(run.scenarios)).get(name).metrics.keyToSecondFrameMs;
	metric(report, folded).p95 = first.p95;
	metric(retry, folded).p95 = second.p95;
	report.scenarios = fastestAttempt(
		report.scenarios,
		retry.scenarios,
		budgetsFile,
	);
	return {
		failures: blockingFindings(
			evaluateReport({ budgets: budgetsFile, report }),
		).map((finding) => finding.reason),
		open: metric(report, open).median,
		folded: metric(report, folded).median,
		p95: metric(report, folded).p95,
	};
}

test("a folded retry can recover a noisy p95 even with a slightly higher median (TOL-689)", () => {
	const noisy = { open: 70, folded: 72, p95: 171 };
	const steady = { open: 76, folded: 78, p95: 95 };
	for (const result of [retryFold(noisy, steady), retryFold(steady, noisy)]) {
		assert.deepEqual(result, { ...steady, failures: [] });
	}
});

test("fold retries cannot combine a good ratio and a good p95 from different launches", () => {
	const noisy = { open: 70, folded: 72, p95: 171 };
	const slow = { open: 50, folded: 80, p95: 95 };
	assert.deepEqual(retryFold(noisy, slow), {
		...noisy,
		failures: ["p95-over-budget"],
	});
});

test("a missing folded p95 cannot win a retry", () => {
	const missing = { open: 70, folded: 72, p95: null };
	const steady = { open: 76, folded: 78, p95: 95 };
	assert.deepEqual(retryFold(missing, steady), { ...steady, failures: [] });
});
