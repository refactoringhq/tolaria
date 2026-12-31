import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
	appEnvironment,
	busAddressFromFdOutput,
	displayFromFdOutput,
	launchFailure,
	missingTools,
} from "./linux-render-perf-app.mjs";
import {
	findMainBuild,
	recordMainBuild,
	snapshotBinary,
} from "./linux-render-perf-baseline.mjs";
import {
	ensureDir,
	listDir,
	makeTempDir,
	readText,
	removeTree,
	writeFile,
} from "./linux-render-perf-files.ts";
import {
	CODE_BLOCK_CASES,
	CODE_BLOCK_LINE_COUNT,
	codeBlockLines,
	codeBlockNote,
	createFixtureVault,
	FOLD_NOTE_CASES,
	FOLD_NOTE_SECTIONS,
	FOLDED_SECTIONS,
	foldNote,
	foldNoteAnchor,
	foldSectionHeading,
	LIST_NOTE_COUNT,
	listNoteName,
	longNote,
	typingNote,
} from "./linux-render-perf-fixture.mjs";
import {
	ACCELERATED_ENV,
	CPU_PAINT_ENV,
	measureAlternating,
} from "./linux-render-perf-gate.mjs";
import {
	LAUNCHES,
	quickOpenReady,
	requestedScenarios,
	screenSummary,
	selectLaunches,
	TYPED_TEXT,
	TYPING_WARMUPS,
} from "./linux-render-perf-scenarios.mjs";

const repoRoot = path.resolve(
	path.dirname(new URL(import.meta.url).pathname),
	"..",
);

test("the app always starts with the production AppImage CPU-paint values, without credentials or Wayland", () => {
	const env = appEnvironment({
		baseEnv: {
			CODESCENE_PAT: "x",
			DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1000/bus",
			GIT_DIR: "/repo/.git",
			HOME: "/home/agent",
			WAYLAND_DISPLAY: "wayland-0",
			WEBKIT_DISABLE_COMPOSITING_MODE: "0",
			XDG_SESSION_TYPE: "wayland",
		},
		display: ":150",
		scenario: { env: CPU_PAINT_ENV, scale: 1 },
		xdgRoot: "/tmp/perf",
	});
	assert.equal(env.WEBKIT_DISABLE_DMABUF_RENDERER, "1");
	assert.equal(env.WEBKIT_DISABLE_COMPOSITING_MODE, "1");
	assert.equal(env.DISPLAY, ":150");
	assert.equal(env.GDK_BACKEND, "x11");
	assert.equal(env.XDG_CONFIG_HOME, "/tmp/perf/config");
	assert.equal(env.HOME, "/home/agent");
	for (const key of [
		"CODESCENE_PAT",
		"DBUS_SESSION_BUS_ADDRESS",
		"GIT_DIR",
		"WAYLAND_DISPLAY",
		"XDG_SESSION_TYPE",
	])
		assert.equal(key in env, false);
});

test("the preflight asks for the desktop tools the app runs at startup, not only the driver", () => {
	// The app's deep-link setup runs update-desktop-database and xdg-mime; without them it panics
	// before WebDriver can attach, which once surfaced on CircleCI only as a 120 s request timeout.
	const installed = new Set([
		"Xvfb",
		"dbus-daemon",
		"xdotool",
		"tauri-driver",
		"WebKitWebDriver",
	]);
	assert.deepEqual(
		missingTools((tool) => installed.has(tool)),
		["update-desktop-database", "xdg-mime"],
	);
	assert.deepEqual(
		missingTools(() => true),
		[],
	);
});

test("the display comes from the number Xvfb claimed, so stale lock files never exhaust the range", () => {
	assert.equal(displayFromFdOutput("241\n"), ":241");
	assert.equal(displayFromFdOutput("0\n"), ":0");
	assert.equal(displayFromFdOutput(""), null);
	assert.equal(
		displayFromFdOutput("24"),
		null,
		"a partial read waits for the newline",
	);
});

test("the app gets its own session bus, because its single-instance setup panics without one", () => {
	// CircleCI machines have no D-Bus session; the app then panicked in tauri-plugin-single-instance
	// ("Invalid address") and the launch surfaced only as a WebDriver timeout.
	assert.deepEqual(
		missingTools((tool) => tool !== "dbus-daemon"),
		["dbus-daemon"],
	);
	assert.equal(
		busAddressFromFdOutput("unix:path=/tmp/dbus-AbC,guid=42\n"),
		"unix:path=/tmp/dbus-AbC,guid=42",
	);
	assert.equal(
		busAddressFromFdOutput("unix:path=/tmp/dbus-AbC"),
		null,
		"a partial read waits for the newline",
	);
	assert.equal(busAddressFromFdOutput(""), null);
});

test("a failed launch reports the last lines the app and driver wrote", () => {
	const log = [
		"starting",
		...Array.from({ length: 30 }, (_, index) => `line ${index}`),
		"thread 'main' panicked: Failed to setup app",
	].join("\n");
	const error = launchFailure(
		new Error("The operation was aborted due to timeout"),
		log,
	);
	assert.match(error.message, /^The operation was aborted due to timeout\n/);
	assert.match(error.message, /Failed to setup app$/);
	assert.doesNotMatch(error.message, /starting/);
	assert.equal(launchFailure(new Error("no log"), "").message, "no log");
});

test("the gated launches cover 1920x1080 typing, code-block, long-note and folded-note typing and scrolling plus 1000x700 typing in the CPU-paint environment", () => {
	const gated = selectLaunches({ diagnostics: false });
	assert.ok(
		gated.every((launch) => launch.env === CPU_PAINT_ENV && launch.scale === 1),
	);
	assert.deepEqual(requestedScenarios(gated), [
		"typing-1920x1080",
		"typing-code-pine-710-1920x1080",
		"typing-code-none-710-1920x1080",
		"typing-code-text-710-1920x1080",
		"typing-code-pine-100-1920x1080",
		"typing-code-pine-1500-1920x1080",
		"scroll-note-1920x1080",
		"scroll-list-1920x1080",
		"typing-long-note-1920x1080",
		"typing-fold-open-1000-1920x1080",
		"typing-fold-folded-1000-1920x1080",
		"typing-1000x700",
	]);
	assert.deepEqual(
		gated.map(
			(launch) => `${launch.windowSize.width}x${launch.windowSize.height}`,
		),
		["1920x1080", "1920x1080", "1000x700"],
	);
});

test("the 2,500-block pair runs separately so CI retries never replay it on a slow baseline (TOL-689)", () => {
	const stress = selectLaunches({ diagnostics: false, only: "folded-2500" });
	assert.deepEqual(requestedScenarios(stress), [
		"typing-fold-open-2500-1920x1080",
		"typing-fold-folded-2500-1920x1080",
	]);
	assert.equal(
		selectLaunches({ diagnostics: false }).includes(stress[0]),
		false,
	);
});

test("diagnostics add the fold stress case, HiDPI scale 2 and the accelerated override without gating them", () => {
	const diagnostics = LAUNCHES.filter((launch) => launch.diagnostic);
	assert.deepEqual(
		diagnostics.map((launch) => [launch.name, launch.scale, launch.env]),
		[
			["folded-2500", 1, CPU_PAINT_ENV],
			["large-hidpi", 2, CPU_PAINT_ENV],
			["large-accelerated", 1, ACCELERATED_ENV],
		],
	);
	assert.equal(selectLaunches({ diagnostics: true }).length, LAUNCHES.length);
});

test("one launch can be measured alone, for repeats and before/after runs", () => {
	assert.deepEqual(
		selectLaunches({ diagnostics: false, only: "large" }).map(
			(launch) => launch.name,
		),
		["large"],
	);
	assert.deepEqual(
		selectLaunches({ diagnostics: false, only: "large-hidpi" }).map(
			(launch) => launch.name,
		),
		["large-hidpi"],
	);
	assert.deepEqual(selectLaunches({ diagnostics: false, only: "nope" }), []);
});

test("typing measures 49 keystrokes after warmups, the vendec method", () => {
	assert.equal(TYPED_TEXT.length - TYPING_WARMUPS, 49);
});

test("the long-code fixtures cover the 710-line vendec block as Pine, unlabeled and text, plus 100 and 1,500 lines of Pine", () => {
	assert.equal(CODE_BLOCK_LINE_COUNT, 710);
	assert.deepEqual(
		CODE_BLOCK_CASES.map(
			(codeBlockCase) =>
				`${codeBlockCase.language || "none"}:${codeBlockLines(codeBlockCase)}`,
		),
		["pine:710", "none:710", "text:710", "pine:100", "pine:1500"],
	);
	for (const codeBlockCase of CODE_BLOCK_CASES) {
		const note = codeBlockNote(codeBlockCase);
		assert.ok(
			note.startsWith(`---\ntype: Note\n---\n\n# ${codeBlockCase.title}`),
		);
		assert.equal(
			note.match(/plot\(close \+ /g)?.length,
			codeBlockLines(codeBlockCase),
		);
		assert.ok(note.includes(`\`\`\`${codeBlockCase.language}\n`));
	}
	const vendecBlock = Buffer.byteLength(codeBlockNote(CODE_BLOCK_CASES[0]));
	assert.ok(vendecBlock > 30_000 && vendecBlock < 36_000, `${vendecBlock}`);
});

test("the fold notes have 1,000 and 2,500 blocks in 10 sections, 3 folded, typed in the last paragraph of the last section (TOL-689)", () => {
	assert.deepEqual(
		FOLD_NOTE_CASES.map((foldNoteCase) => foldNoteCase.blocks),
		[1000, 2500],
	);
	assert.deepEqual(FOLDED_SECTIONS, [2, 5, 8]);
	for (const foldNoteCase of FOLD_NOTE_CASES) {
		const note = foldNote(foldNoteCase);
		const body = note.split(`# ${foldNoteCase.title}\n`).at(1);
		const blocks = body.split("\n").filter((line) => line.trim() !== "");
		assert.equal(blocks.length, foldNoteCase.blocks);
		assert.equal(
			blocks.filter((line) => line.startsWith("## ")).length,
			FOLD_NOTE_SECTIONS,
		);
		assert.ok(note.includes(`## ${foldSectionHeading(FOLD_NOTE_SECTIONS)}\n`));
		const lastSection = body
			.split(`## ${foldSectionHeading(FOLD_NOTE_SECTIONS)}\n`)
			.at(1);
		assert.ok(
			lastSection.includes(`\n${foldNoteAnchor(foldNoteCase)} `),
			foldNoteCase.title,
		);
		assert.equal(
			note.split(`\n${foldNoteAnchor(foldNoteCase)} `).length,
			2,
			"the anchor paragraph is unique",
		);
	}
});

test("quick open is confirmed only once the typed title is the selected match", () => {
	// On a slow CircleCI machine Return reached quick open before the search found the note, so
	// the app created an empty note with that title and the gate waited for text forever.
	const title = "Perf Typing Probe";
	const ready = {
		firstResult: "Perf Typing Probe Note",
		open: true,
		query: title,
	};
	assert.equal(quickOpenReady(ready, title), true);
	assert.equal(quickOpenReady({ ...ready, firstResult: null }, title), false);
	assert.equal(
		quickOpenReady({ ...ready, firstResult: "Perf list entry 1" }, title),
		false,
	);
	assert.equal(quickOpenReady({ ...ready, query: "Perf Typ" }, title), false);
	assert.equal(quickOpenReady({ ...ready, open: false }, title), false);
	assert.equal(quickOpenReady(null, title), false);
});

test("a failed measurement says what the window showed", () => {
	const summary = screenSummary({
		dialogs: ["Quick open"],
		editor: "\n",
		text: `Notes\n\n  Perf Typing Probe\n${"x".repeat(900)}`,
		title: "Tolaria",
	});
	assert.match(
		summary,
		/^window "Tolaria"; dialogs: Quick open; editor: \(empty\); text: Notes Perf Typing Probe x+$/,
	);
	assert.ok(summary.length < 400);
	assert.equal(
		screenSummary({ dialogs: [], editor: null, text: "", title: "" }),
		'window ""; dialogs: none; editor: none; text: (empty)',
	);
});

test("the fixture adds a short typing note, a long note and a scrollable list to a demo vault copy", () => {
	assert.match(typingNote(), /^---\ntype: Note\n---\n\n# Perf Typing Probe\n/);
	assert.match(longNote(), /## Section 120\n/);
	assert.equal(listNoteName(7), "perf-list-0007.md");

	const workDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "perf-fixture-test-",
	});
	const repoHead = execFileSync("git", ["rev-parse", "HEAD"], {
		cwd: repoRoot,
		encoding: "utf8",
	});
	process.env.GIT_DIR = path.join(workDir, "not-the-fixture.git");
	try {
		const vaultDir = createFixtureVault({
			repoRoot,
			vaultDir: path.join(workDir, "vault"),
		});
		assert.equal(
			listDir({ dir: path.join(vaultDir, "perf-list") }).length,
			LIST_NOTE_COUNT,
		);
		assert.equal(
			readText({ file: path.join(vaultDir, "perf-typing-probe.md") }),
			typingNote(),
		);
		CODE_BLOCK_CASES.forEach((codeBlockCase, index) => {
			assert.equal(
				readText({
					file: path.join(vaultDir, `perf-long-code-${index + 1}.md`),
				}),
				codeBlockNote(codeBlockCase),
			);
		});
		FOLD_NOTE_CASES.forEach((foldNoteCase, index) => {
			assert.equal(
				readText({
					file: path.join(vaultDir, `perf-fold-note-${index + 1}.md`),
				}),
				foldNote(foldNoteCase),
			);
		});
		assert.ok(listDir({ dir: vaultDir }).includes(".git"));
		delete process.env.GIT_DIR;
		assert.equal(
			execFileSync("git", ["rev-parse", "HEAD"], {
				cwd: repoRoot,
				encoding: "utf8",
			}),
			repoHead,
		);
	} finally {
		delete process.env.GIT_DIR;
		removeTree({ dir: workDir });
	}
});

function gitRepoWithCommits(dir, count) {
	// Drop GIT_DIR and friends a git hook exports, so these commits never reach the real repo.
	const baseEnv = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
	);
	const git = (args) =>
		execFileSync("git", args, {
			cwd: dir,
			encoding: "utf8",
			env: {
				...baseEnv,
				GIT_AUTHOR_EMAIL: "t@t",
				GIT_AUTHOR_NAME: "t",
				GIT_COMMITTER_EMAIL: "t@t",
				GIT_COMMITTER_NAME: "t",
			},
		}).trim();
	git(["init", "-q", "-b", "main"]);
	for (let index = 0; index < count; index += 1)
		git(["commit", "-q", "--allow-empty", "-m", `c${index}`]);
	return git(["rev-list", "HEAD"]).split("\n");
}

test("records passing builds and measures the newest one already on main, keeping two", () => {
	const workDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "perf-baseline-test-",
	});
	try {
		const gitDir = path.join(workDir, "repo");
		ensureDir({ dir: gitDir });
		const shas = gitRepoWithCommits(gitDir, 4);
		const binary = path.join(workDir, "fake-tolaria");
		writeFile({ file: binary, content: "not an ELF file" });
		const baselineDir = path.join(workDir, "builds");
		for (const sha of [shas[3], shas[2], shas[1]])
			recordMainBuild({
				baselineDir,
				binary,
				repoRoot: gitDir,
				report: { sha },
			});
		assert.deepEqual(listDir({ dir: baselineDir }), [shas[1], shas[2]].sort());
		const found = findMainBuild({
			baselineDir,
			baselineRef: "HEAD",
			headSha: shas[0],
			repoRoot: gitDir,
		});
		assert.equal(found.sha, shas[1]);
		assert.equal(readText({ file: found.binary }), "not an ELF file");
		assert.equal(
			findMainBuild({
				baselineDir,
				baselineRef: shas[3],
				headSha: shas[0],
				repoRoot: gitDir,
			}),
			null,
		);
		assert.equal(
			findMainBuild({
				baselineDir: path.join(workDir, "missing"),
				baselineRef: "HEAD",
				headSha: shas[0],
				repoRoot: gitDir,
			}),
			null,
		);
	} finally {
		removeTree({ dir: workDir });
	}
});

test("measures a private copy of the candidate, so a later build into the shared target dir cannot swap it", () => {
	const workDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "perf-snapshot-test-",
	});
	try {
		const binary = path.join(workDir, "fake-tolaria");
		writeFile({ file: binary, content: "candidate build" });
		const snapshot = snapshotBinary({
			binary,
			dir: path.join(workDir, "candidate"),
		});
		writeFile({ file: binary, content: "another worktree build" });
		assert.notEqual(snapshot, binary);
		assert.equal(readText({ file: snapshot }), "candidate build");
	} finally {
		removeTree({ dir: workDir });
	}
});

test("a screenshot still lands when another step removed the output folder mid-run (TOL-574 push)", () => {
	const workDir = makeTempDir({
		parent: os.tmpdir(),
		prefix: "perf-outdir-test-",
	});
	try {
		const outDir = ensureDir({
			dir: path.join(workDir, "test-results", "linux-render-perf"),
		});
		removeTree({ dir: path.join(workDir, "test-results") });
		const file = path.join(outDir, "candidate-large.png");
		writeFile({ file, content: "png bytes" });
		assert.equal(readText({ file }), "png bytes");
	} finally {
		removeTree({ dir: workDir });
	}
});

test("each fold comparison starts both editors with a fresh note on both builds", async () => {
	for (const only of ["folded", "folded-2500"]) {
		const launches = selectLaunches({ only });
		const calls = [];
		const measured = await measureAlternating({
			binaries: { candidate: "new", main: "old" },
			launches,
			measure: async ({ binary, launch }) => {
				const names = requestedScenarios([launch]);
				calls.push([binary, ...names]);
				return Object.fromEntries(names.map((name) => [name, binary]));
			},
		});
		const expected = requestedScenarios(launches);
		assert.deepEqual(
			calls,
			["old", "new"].flatMap((binary) =>
				expected.map((name) => [binary, name]),
			),
		);
		assert.deepEqual(Object.keys(measured.main), expected);
		assert.deepEqual(Object.keys(measured.scenarios), expected);
	}
});
