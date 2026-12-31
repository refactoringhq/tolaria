import { execFileSync } from "node:child_process";
import type {
	RecentChangeRecord,
	ScenarioDefinition,
} from "../scenarios/schema.ts";

export interface GitCommitSummary {
	commitSha: string;
	shortSha: string;
	date: string;
	subject: string;
	files: string[];
}

const RECORD_SEP = "\x1e";
const FIELD_SEP = "\x1f";

function parseCommitHeader(
	header: string,
): { commitSha: string; date: string; subject: string } | null {
	const [commitSha, date, subject] = header.split(FIELD_SEP);
	const allPresent = Boolean(commitSha) && Boolean(date) && Boolean(subject);
	return allPresent
		? { commitSha: commitSha ?? "", date: date ?? "", subject: subject ?? "" }
		: null;
}

function parseCommitBlock(block: string): GitCommitSummary | null {
	const trimmed = block.trim();
	if (!trimmed) return null;
	const [header, ...fileLines] = trimmed.split("\n");
	const parsed = header ? parseCommitHeader(header) : null;
	if (!parsed) return null;
	const files = fileLines.map((line) => line.trim()).filter(Boolean);
	return {
		...parsed,
		shortSha: parsed.commitSha.slice(0, 8),
		files,
	};
}

export function parseGitLogOutput(raw: string): GitCommitSummary[] {
	return raw
		.split(RECORD_SEP)
		.map(parseCommitBlock)
		.filter((item): item is GitCommitSummary => item !== null);
}

export function readRecentGitCommits(
	repoRoot: string,
	limit = 60,
): GitCommitSummary[] {
	try {
		const raw = execFileSync(
			"git",
			[
				"log",
				"-n",
				String(limit),
				`--format=${RECORD_SEP}%H${FIELD_SEP}%cI${FIELD_SEP}%s`,
				"--name-only",
			],
			{ cwd: repoRoot, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 },
		);
		return parseGitLogOutput(raw);
	} catch {
		return [];
	}
}

function hintMatchesFile(hint: string, filePath: string): boolean {
	const normalizedHint = hint.replace(/^\/+/u, "");
	if (normalizedHint.endsWith("/")) {
		return filePath.startsWith(normalizedHint);
	}
	return filePath === normalizedHint;
}

export function matchRecentChangesForScenario(
	scenario: ScenarioDefinition,
	commits: readonly GitCommitSummary[],
	maxChanges = 5,
): RecentChangeRecord[] {
	const hints = (scenario.componentHints ?? []).filter(
		(hint) => !hint.startsWith("tolaria-cloud/"),
	);
	if (hints.length === 0) return [];

	const matched: RecentChangeRecord[] = [];
	for (const commit of commits) {
		const matchedFiles = commit.files.filter((file) =>
			hints.some((hint) => hintMatchesFile(hint, file)),
		);
		if (matchedFiles.length === 0) continue;
		matched.push({
			commitSha: commit.commitSha,
			shortSha: commit.shortSha,
			date: commit.date,
			subject: commit.subject,
			matchedFiles,
		});
		if (matched.length >= maxChanges) break;
	}
	return matched;
}
