#!/usr/bin/env node
// Linux render latency gate (TOL-512, docs/PERFORMANCE.md): starts the real Linux desktop app
// under Xvfb with the production CPU-paint start environment and fails on a budget miss or a
// material rise versus the newest recorded main build, measured in the same run.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { launchApp, missingTools } from "./linux-render-perf-app.mjs";
import {
	findMainBuild,
	recordMainBuild,
	snapshotBinary,
} from "./linux-render-perf-baseline.mjs";
import {
	ensureDir,
	makeTempDir,
	pathExists,
	readText,
	removeTree,
	writeFile,
} from "./linux-render-perf-files.ts";
import { createFixtureVault } from "./linux-render-perf-fixture.mjs";
import {
	blockingFindings,
	evaluateReport,
	fastestAttempt,
	measureAlternating,
	scenariosToRemeasure,
	touchesRenderInputs,
} from "./linux-render-perf-gate.mjs";
import { renderMarkdown } from "./linux-render-perf-report.mjs";
import {
	describeScreen,
	requestedScenarios,
	runLaunchSteps,
	selectLaunches,
} from "./linux-render-perf-scenarios.mjs";

const repoRoot = path.resolve(
	path.dirname(new URL(import.meta.url).pathname),
	"..",
);
const MAX_ATTEMPTS = 3;

const say = (text) => process.stdout.write(`${text}\n`);

const { values: options } = parseArgs({
	options: {
		"baseline-dir": { type: "string" },
		"baseline-ref": { type: "string" },
		binary: { type: "string" },
		budgets: {
			default: path.join(repoRoot, ".linux-render-perf-budgets.json"),
			type: "string",
		},
		build: { default: false, type: "boolean" },
		"changed-since": { type: "string" },
		diagnostics: { default: false, type: "boolean" },
		launch: { type: "string" },
		"out-dir": {
			default: path.join(repoRoot, "test-results", "linux-render-perf"),
			type: "string",
		},
		record: { default: false, type: "boolean" },
	},
});

function commandOutput(command, args) {
	try {
		return execFileSync(command, args, {
			cwd: repoRoot,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return "";
	}
}

function debugBinary() {
	const targetDir =
		process.env.CARGO_TARGET_DIR || path.join(repoRoot, "src-tauri", "target");
	return path.join(targetDir, "debug", "tolaria");
}

function buildApp() {
	console.log(
		"Building the Linux desktop app (production renderer, debug Rust, no bundle)...",
	);
	execFileSync("pnpm", ["tauri", "build", "--debug", "--no-bundle"], {
		cwd: repoRoot,
		env: { ...process.env, CI: "true" },
		stdio: "inherit",
	});
}

function gpuDescription() {
	const drm = existsSync("/sys/class/drm")
		? readdirSync("/sys/class/drm").filter((name) => /^card\d+$/.test(name))
		: [];
	const vendors = drm
		.map((card) =>
			commandOutput("cat", [`/sys/class/drm/${card}/device/vendor`]),
		)
		.filter(Boolean);
	return vendors.length
		? `DRM vendors ${vendors.join(", ")} (unused: LIBGL_ALWAYS_SOFTWARE=1 under Xvfb)`
		: "none (no DRM device; Mesa software rendering)";
}

function hostFacts() {
	const webkitVersion =
		commandOutput("pkg-config", ["--modversion", "webkit2gtk-4.1"]) ||
		commandOutput("dpkg-query", ["-W", "libwebkit2gtk-4.1-0"])
			.split("\t")
			.at(1);
	return {
		cpuModel: os.cpus()[0]?.model ?? "unknown",
		display: "Xvfb (X11, no window manager)",
		gpu: gpuDescription(),
		kernel: os.release(),
		loadAverage: os.loadavg()[0].toFixed(1),
		logicalCpus: os.cpus().length,
		wayland:
			"no (WAYLAND_DISPLAY and XDG_SESSION_TYPE removed; a real Wayland GPU session needs a Linux device)",
		webkitVersion: webkitVersion || "unknown",
	};
}

// CircleCI keeps the screenshot as an artifact; the log line says what the window showed.
async function failedLaunchError({ app, error, file }) {
	const screen = await describeScreen(app).catch(
		(screenError) => `unreadable (${screenError.message})`,
	);
	await app.session
		.screenshot()
		.then((content) => writeFile({ file, content }))
		.catch(() => null);
	throw new Error(`${error.message}\n  screen: ${screen}`, { cause: error });
}

async function measureLaunch({ binary, label, launch, context }) {
	say(
		`Launching ${label} ${launch.name}: ${launch.windowSize.width}x${launch.windowSize.height} @${launch.scale}x ${JSON.stringify(launch.env)}`,
	);
	// A fresh vault per launch: text typed by one launch must never reach the next one.
	const vaultDir = createFixtureVault({
		repoRoot,
		vaultDir: makeTempDir({ parent: context.workDir, prefix: "vault-" }),
	});
	const app = await launchApp({
		binary,
		scenario: launch,
		vaultDir,
		workDir: context.workDir,
	});
	try {
		const results = await runLaunchSteps(app, launch).catch((error) =>
			failedLaunchError({
				app,
				error,
				file: path.join(context.outDir, `${label}-${launch.name}-failed.png`),
			}),
		);
		writeFile({
			file: path.join(context.outDir, `${label}-${launch.name}.png`),
			content: await app.session.screenshot(),
		});
		return results;
	} finally {
		await app.close();
	}
}

function launchesFor(launches, scenarioNames) {
	return launches.filter((launch) =>
		launch.steps.some(([, scenarioName]) =>
			scenarioNames.includes(scenarioName),
		),
	);
}

async function measureRounds({
	binaries,
	launches,
	measure,
	evaluate,
	budgets,
}) {
	let measured = await measureAlternating({
		binaries,
		launches,
		measure,
		round: 0,
	});
	measured.pairs = [{ main: measured.main, scenarios: measured.scenarios }];
	if (measured.mainError)
		say(
			`The main build could not be measured, so only the budgets are checked: ${measured.mainError}`,
		);
	const retryBinaries = measured.mainError
		? { candidate: binaries.candidate }
		: binaries;
	for (let attempt = 2; attempt <= MAX_ATTEMPTS; attempt += 1) {
		const retry = launchesFor(
			launches,
			scenariosToRemeasure(evaluate(measured)),
		);
		if (retry.length === 0) break;
		say(
			`Attempt ${attempt}/${MAX_ATTEMPTS}: re-measuring ${retry.map((launch) => launch.name).join(", ")}`,
		);
		const next = await measureAlternating({
			binaries: retryBinaries,
			launches: retry,
			measure,
			round: attempt - 1,
		});
		measured = {
			...measured,
			main: fastestAttempt(measured.main, next.main),
			pairs: next.mainError
				? measured.pairs
				: [...measured.pairs, { main: next.main, scenarios: next.scenarios }],
			scenarios: fastestAttempt(measured.scenarios, next.scenarios, budgets),
		};
	}
	return measured;
}

// Re-measures only the launches whose scenarios block, keeping each build's fastest attempt:
// noise only ever slows a run down, while a real regression is slow in every attempt.
async function measureWithRetries({
	binaries,
	launches,
	outDir,
	evaluate,
	budgets,
}) {
	const workDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "tolaria-linux-render-perf-",
	});
	try {
		const context = { outDir, workDir };
		const measure = ({ binary, label, launch }) =>
			measureLaunch({ binary, context, label, launch });
		return await measureRounds({
			binaries,
			launches,
			measure,
			evaluate,
			budgets,
		});
	} catch (error) {
		throw new Error(`measuring the launches failed: ${error.message}`, {
			cause: error,
		});
	} finally {
		removeTree({ dir: workDir });
	}
}

function candidateBinary() {
	const missing = missingTools((tool) =>
		Boolean(commandOutput("which", [tool])),
	);
	if (missing.length)
		throw new Error(
			`missing ${missing.join(", ")}; install xvfb, xdotool, webkit2gtk-driver, desktop-file-utils, xdg-utils and \`cargo install tauri-driver --locked\``,
		);
	if (options.build) buildApp();
	const binary = options.binary ?? debugBinary();
	if (!pathExists({ target: binary }))
		throw new Error(`no app binary at ${binary}; pass --build or --binary`);
	return binary;
}

function writeOutputs({ outDir, baseline, baselineError, findings, report }) {
	const markdown = renderMarkdown({
		baseline,
		baselineError,
		findings,
		report,
	});
	writeFile({
		file: path.join(outDir, "report.json"),
		content: `${JSON.stringify({ baseline, baselineError, findings, report }, null, 2)}\n`,
	});
	writeFile({ file: path.join(outDir, "report.md"), content: markdown });
	process.stdout.write(markdown);
}

// The hook skips the gate (and its app build) when the push changes nothing the desktop app
// renders; with no merge base it cannot tell, so it measures.
function renderInputsUnchanged(ref) {
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
	);
	const git = (args) =>
		execFileSync("git", args, {
			cwd: repoRoot,
			encoding: "utf8",
			env,
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	try {
		const base = git(["merge-base", "HEAD", ref]);
		return !touchesRenderInputs(
			git(["diff", "--name-only", base, "HEAD"]).split("\n").filter(Boolean),
		);
	} catch {
		return false;
	}
}

function skippedForUnchangedInputs() {
	const ref = options["changed-since"];
	if (!ref || !renderInputsUnchanged(ref)) return false;
	say(
		`Linux render latency gate skipped: nothing the desktop app renders changed since ${ref}.`,
	);
	return true;
}

function defaultBaselineRef() {
	return commandOutput("git", ["rev-parse", "--verify", "origin/main"])
		? "origin/main"
		: "HEAD";
}

// Everything one run compares: the launches, the stored main build and how a measurement
// becomes a report, a baseline and findings.
function gatePlan({ sha }) {
	const launches = selectLaunches({
		diagnostics: options.diagnostics,
		only: options.launch,
	});
	const baselineRef = options["baseline-ref"] ?? defaultBaselineRef();
	const mainBuild = findMainBuild({
		baselineDir: options["baseline-dir"],
		baselineRef,
		headSha: sha,
		repoRoot,
	});
	const budgets = JSON.parse(readText({ file: options.budgets }));
	const host = hostFacts();
	const reportFor = (scenarios) => ({
		host,
		recordedAt: new Date().toISOString(),
		requestedScenarios: requestedScenarios(launches),
		scenarios,
		sha,
	});
	const baselineFor = (measured) =>
		mainBuild && !measured.mainError
			? { scenarios: measured.main, sha: mainBuild.sha }
			: null;
	const evaluate = (measured) =>
		evaluateReport({
			baseline: baselineFor(measured),
			budgets,
			pairs: measured.pairs,
			report: reportFor(measured.scenarios),
		});
	return { baselineFor, budgets, evaluate, launches, mainBuild, reportFor };
}

async function measureAndJudge(binary) {
	const outDir = ensureDir({ dir: options["out-dir"] });
	const plan = gatePlan({ sha: commandOutput("git", ["rev-parse", "HEAD"]) });

	const measured = await measureWithRetries({
		binaries: { candidate: binary, main: plan.mainBuild?.binary },
		budgets: plan.budgets,
		evaluate: plan.evaluate,
		launches: plan.launches,
		outDir,
	});
	const report = {
		...plan.reportFor(measured.scenarios),
		attempts: measured.pairs,
	};
	const findings = plan.evaluate(measured);
	writeOutputs({
		baseline: plan.baselineFor(measured),
		baselineError: measured.mainError,
		findings,
		outDir,
		report,
	});

	if (blockingFindings(findings).length) {
		console.error(
			"Linux render latency gate FAILED (docs/PERFORMANCE.md explains each budget).",
		);
		process.exitCode = 1;
		return;
	}
	if (options.record && options["baseline-dir"])
		recordMainBuild({
			baselineDir: options["baseline-dir"],
			binary,
			report,
			repoRoot,
		});
}

// The gate measures (and records) a private copy of the build: the shared target dir may be
// rebuilt by another worktree while it runs (TOL-541).
async function main() {
	if (skippedForUnchangedInputs()) return;
	const snapshotDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "tolaria-linux-render-perf-candidate-",
	});
	try {
		await measureAndJudge(
			snapshotBinary({ binary: candidateBinary(), dir: snapshotDir }),
		);
	} finally {
		removeTree({ dir: snapshotDir });
	}
}

// A runner that kills a timed-out push and removes its worktree can leave this process running;
// say so instead of reporting the missing file it trips over next (TOL-574 push, 2026-12-15).
function vanishedCheckout() {
	return pathExists({ target: path.join(repoRoot, "package.json") })
		? ""
		: ` (the checkout at ${repoRoot} was removed while the gate ran; did a push timeout kill the hook and clean its worktree?)`;
}

main().catch((error) => {
	console.error(
		`Linux render latency gate could not measure: ${error.message}${vanishedCheckout()}`,
	);
	process.exitCode = 1;
});
