import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getScenarioByKey } from "../scenarios/registry.ts";
import {
	type BaselineManifest,
	baselineEntryKey,
	type CaptureVariantRecord,
	type CatalogManifest,
	type CatalogPlatform,
	type CatalogScreenEntry,
	type CatalogTheme,
	type CatalogViewport,
	type ProposalRecord,
} from "../scenarios/schema.ts";
import { mergeCatalog } from "./manifestMerger.ts";
import {
	assertWithinRoot,
	readJsonFile,
	sanitizeSlug,
	writeBinaryFile,
	writeJsonFile,
} from "./pathSafety.ts";

export interface ApproveOptions {
	catalogRoot: string;
	platform?: CatalogPlatform;
	screenKeys?: readonly string[];
	tolariaSha?: string;
}

export interface RegisterProposalOptions {
	catalogRoot: string;
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	imageBytes: Buffer;
	title: string;
	author: string;
	rationale: string;
	linearIssue?: string;
	status?: ProposalRecord["status"];
}

interface ProposalStore {
	schemaVersion: 1;
	proposals: ProposalRecord[];
}

function shouldApproveScreen(
	screen: CatalogScreenEntry,
	options: ApproveOptions,
): boolean {
	if (options.platform && screen.scenario.platform !== options.platform) {
		return false;
	}
	if (options.screenKeys && options.screenKeys.length > 0) {
		return options.screenKeys.includes(screen.scenario.key);
	}
	return true;
}

async function promoteVariantToBaseline(params: {
	catalogRoot: string;
	screen: CatalogScreenEntry;
	variant: CaptureVariantRecord;
	baseline: BaselineManifest;
	reviewedAt: string;
}): Promise<void> {
	const { catalogRoot, screen, variant, baseline, reviewedAt } = params;
	const sourceAbs = assertWithinRoot(
		catalogRoot,
		join("public", variant.imagePath),
	);
	const bytes = await readFile(sourceAbs);
	const filename = `${sanitizeSlug(screen.scenario.key)}__${variant.viewport}__${variant.theme}.png`;
	const relImagePath = join(screen.scenario.platform, filename);
	await writeBinaryFile(
		catalogRoot,
		join("data/baselines", relImagePath),
		bytes,
	);
	const key = baselineEntryKey(
		screen.scenario.key,
		variant.viewport,
		variant.theme,
	);
	baseline.entries[key] = {
		screenKey: screen.scenario.key,
		platform: screen.scenario.platform,
		viewport: variant.viewport,
		theme: variant.theme,
		imagePath: relImagePath,
		sha256: variant.sha256,
		width: variant.width,
		height: variant.height,
		reviewedAt,
		commitSha: variant.commitSha,
	};
}

export async function approveBaseline(
	options: ApproveOptions,
): Promise<{ approvedVariants: number; manifest: CatalogManifest }> {
	const { catalogRoot } = options;
	const currentManifest = await readJsonFile<CatalogManifest>(
		catalogRoot,
		"public/catalog-data/catalog.json",
	);
	if (!currentManifest) {
		throw new Error("No catalog.json found. Run merge before approving.");
	}
	const reviewedAt = new Date().toISOString();
	const baseline: BaselineManifest = (await readJsonFile<BaselineManifest>(
		catalogRoot,
		"data/baselines/baseline.json",
	)) ?? { schemaVersion: 1, updatedAt: reviewedAt, entries: {} };

	let approvedVariants = 0;
	for (const screen of currentManifest.screens) {
		if (!shouldApproveScreen(screen, options)) continue;
		for (const variant of Object.values(screen.current)) {
			await promoteVariantToBaseline({
				catalogRoot,
				screen,
				variant,
				baseline,
				reviewedAt,
			});
			approvedVariants += 1;
		}
	}

	baseline.updatedAt = reviewedAt;
	await writeJsonFile(catalogRoot, "data/baselines/baseline.json", baseline);
	const manifest = await mergeCatalog({
		catalogRoot,
		tolariaSha: options.tolariaSha ?? currentManifest.build.tolariaSha,
		branch: currentManifest.build.branch,
		buildLabel: currentManifest.build.buildLabel,
	});
	return { approvedVariants, manifest };
}

export async function registerProposal(
	options: RegisterProposalOptions,
): Promise<{ proposal: ProposalRecord; manifest: CatalogManifest }> {
	const scenario = getScenarioByKey(options.screenKey);
	if (!scenario) {
		throw new Error(`Unknown scenario key: ${options.screenKey}`);
	}
	const store: ProposalStore = (await readJsonFile<ProposalStore>(
		options.catalogRoot,
		"data/proposals/proposals.json",
	)) ?? { schemaVersion: 1, proposals: [] };

	const id = `prop-${randomUUID().slice(0, 8)}`;
	const filename = `${sanitizeSlug(id)}__${sanitizeSlug(options.screenKey)}__${options.viewport}__${options.theme}.png`;
	const relImagePath = join(scenario.platform, filename);
	await writeBinaryFile(
		options.catalogRoot,
		join("data/proposals", relImagePath),
		options.imageBytes,
	);

	const proposal: ProposalRecord = {
		id,
		screenKey: options.screenKey,
		platform: scenario.platform,
		viewport: options.viewport,
		theme: options.theme,
		imagePath: relImagePath,
		title: options.title,
		author: options.author,
		rationale: options.rationale,
		createdAt: new Date().toISOString(),
		linearIssue: options.linearIssue,
		status: options.status ?? "review",
	};

	store.proposals = [
		proposal,
		...store.proposals.filter(
			(item) =>
				item.screenKey !== proposal.screenKey ||
				item.viewport !== proposal.viewport ||
				item.theme !== proposal.theme ||
				item.title !== proposal.title,
		),
	];
	await writeJsonFile(
		options.catalogRoot,
		"data/proposals/proposals.json",
		store,
	);
	const manifest = await mergeCatalog({ catalogRoot: options.catalogRoot });
	return { proposal, manifest };
}
