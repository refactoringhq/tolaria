import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRegistry } from "../scenarios/registry.ts";
import type {
	CatalogManifest,
	CatalogPlatform,
	CatalogTheme,
	CatalogViewport,
} from "../scenarios/schema.ts";
import { approveBaseline, registerProposal } from "./baselineEngine.ts";
import { mergeCatalog } from "./manifestMerger.ts";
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

function readAllFlags(args: readonly string[], flag: string): string[] {
	const values: string[] = [];
	for (let i = 0; i < args.length; i += 1) {
		if (args[i] === flag && args[i + 1]) {
			values.push(args[i + 1] ?? "");
		}
	}
	return values;
}

function printSummary(manifest: CatalogManifest): void {
	const { desktop, web, all } = manifest.summary;
	console.log(`Tolaria UI Catalog (${manifest.build.tolariaSha})`);
	console.log(
		`  Desktop: ${desktop.capturedScreens}/${desktop.totalScreens} captured, ${desktop.changedScreens} changed, ${desktop.newScreens} new (${desktop.flowCount} flows)`,
	);
	console.log(
		`  Web:     ${web.capturedScreens}/${web.totalScreens} captured, ${web.partialScreens} partial, ${web.plannedOrExternalScreens} planned/external, ${web.changedScreens} changed, ${web.newScreens} new (${web.flowCount} flows)`,
	);
	console.log(
		`  Total:   ${all.capturedScreens}/${all.totalScreens} fully captured across ${all.flowCount} flows`,
	);
}

async function runValidate(): Promise<void> {
	const errors = validateRegistry();
	if (errors.length > 0) {
		for (const err of errors) console.error(`ERROR: ${err}`);
		process.exitCode = 1;
		return;
	}
	console.log("UI Catalog scenario registry is valid.");
}

async function runMerge(args: readonly string[]): Promise<void> {
	const git = readGitMetadata();
	const buildLabel = readFlag(args, "--label");
	const manifest = await mergeCatalog({
		catalogRoot: CATALOG_ROOT,
		tolariaSha: git.sha,
		branch: git.branch,
		buildLabel,
	});
	printSummary(manifest);
}

async function runApprove(args: readonly string[]): Promise<void> {
	const platformRaw = readFlag(args, "--platform");
	const platform =
		platformRaw === "desktop" || platformRaw === "web"
			? (platformRaw as CatalogPlatform)
			: undefined;
	const screenKeys = readAllFlags(args, "--screen");
	const git = readGitMetadata();
	const result = await approveBaseline({
		catalogRoot: CATALOG_ROOT,
		platform,
		screenKeys: screenKeys.length > 0 ? screenKeys : undefined,
		tolariaSha: git.sha,
	});
	console.log(`Approved ${result.approvedVariants} captured variant(s).`);
	printSummary(result.manifest);
}

async function runPropose(args: readonly string[]): Promise<void> {
	const screenKey = readFlag(args, "--screen");
	const imageFile = readFlag(args, "--image");
	const title = readFlag(args, "--title") ?? "Design exploration";
	const author = readFlag(args, "--author") ?? "Agent";
	const rationale = readFlag(args, "--rationale") ?? "";
	const linearIssue = readFlag(args, "--linear");
	const viewport = (readFlag(args, "--viewport") ??
		"desktop") as CatalogViewport;
	const theme = (readFlag(args, "--theme") ?? "light") as CatalogTheme;

	if (!screenKey || !imageFile) {
		throw new Error(
			"Usage: propose --screen <key> --image <png-path> [--title ...] [--author ...]",
		);
	}
	const bytes = await readFile(resolve(process.cwd(), imageFile));
	const { proposal } = await registerProposal({
		catalogRoot: CATALOG_ROOT,
		screenKey,
		viewport,
		theme,
		imageBytes: bytes,
		title,
		author,
		rationale,
		linearIssue,
	});
	console.log(`Registered proposal ${proposal.id} for ${proposal.screenKey}.`);
}

async function runStats(): Promise<void> {
	const manifest = await readJsonFile<CatalogManifest>(
		CATALOG_ROOT,
		"public/catalog-data/catalog.json",
	);
	if (!manifest) {
		console.error("No catalog.json found. Run merge first.");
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
			await runMerge(args);
			break;
		case "approve":
			await runApprove(args);
			break;
		case "propose":
			await runPropose(args);
			break;
		case "stats":
			await runStats();
			break;
		default:
			console.error(
				"Unknown command. Use: validate | merge | approve | propose | stats",
			);
			process.exitCode = 1;
	}
}

main().catch((error: unknown) => {
	console.error(error instanceof Error ? error.message : String(error));
	process.exitCode = 1;
});
