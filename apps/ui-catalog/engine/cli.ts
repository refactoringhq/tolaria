import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateRegistry } from "../scenarios/registry.ts";
import type { CatalogManifest } from "../scenarios/schema.ts";
import { buildCatalogManifest } from "./manifestBuilder.ts";
import { readJsonFile } from "./pathSafety.ts";

const CATALOG_ROOT = fileURLToPath(new URL("..", import.meta.url));
const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));

function readGitMetadata(): { sha: string; branch: string } {
	try {
		const sha = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
			cwd: REPO_ROOT,
			encoding: "utf8",
		}).trim();
		const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
			cwd: REPO_ROOT,
			encoding: "utf8",
		}).trim();
		return { sha, branch };
	} catch {
		return { sha: "local", branch: "main" };
	}
}

function readFlag(args: readonly string[], flag: string): string | undefined {
	const idx = args.indexOf(flag);
	return idx >= 0 ? args[idx + 1] : undefined;
}

function printSummary(manifest: CatalogManifest): void {
	const { desktop, web, all } = manifest.summary;
	console.log(`Tolaria Live UI Catalog (${manifest.build.tolariaSha})`);
	console.log(
		`  Desktop: ${desktop.liveScreens}/${desktop.totalScreens} live, ${desktop.recentlyChangedScreens} recently changed (${desktop.flowCount} flows)`,
	);
	console.log(
		`  Web:     ${web.liveScreens}/${web.totalScreens} live, ${web.externalScreens} external, ${web.missingScreens} missing (${web.flowCount} flows)`,
	);
	console.log(
		`  Total:   ${all.liveScreens}/${all.totalScreens} live interactive screens across ${all.flowCount} flows`,
	);
}

async function runValidate(): Promise<void> {
	const errors = validateRegistry();
	if (errors.length > 0) {
		for (const err of errors) console.error(`ERROR: ${err}`);
		process.exitCode = 1;
		return;
	}
	console.log(
		"UI Catalog scenario registry and live mounts are valid (100% mapped).",
	);
}

async function runBuildManifest(args: readonly string[]): Promise<void> {
	const git = readGitMetadata();
	const buildLabel = readFlag(args, "--label");
	const manifest = await buildCatalogManifest({
		repoRoot: REPO_ROOT,
		catalogRoot: CATALOG_ROOT,
		tolariaSha: git.sha,
		branch: git.branch,
		buildLabel,
	});
	printSummary(manifest);
}

async function runStats(): Promise<void> {
	const manifest = await readJsonFile<CatalogManifest>(
		CATALOG_ROOT,
		"public/catalog-data/catalog.json",
	);
	if (!manifest) {
		console.error("No catalog.json found. Run merge / build-manifest first.");
		process.exitCode = 1;
		return;
	}
	printSummary(manifest);
}

async function main(): Promise<void> {
	const [command, ...args] = process.argv.slice(2);
	switch (command) {
		case "validate":
			await runValidate();
			break;
		case "merge":
		case "build-manifest":
			await runBuildManifest(args);
			break;
		case "stats":
			await runStats();
			break;
		default:
			console.error("Unknown command. Use: validate | build-manifest | stats");
			process.exitCode = 1;
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
