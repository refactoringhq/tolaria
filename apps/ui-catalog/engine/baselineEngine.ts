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
	assertValidPlatform,
	assertValidTheme,
	assertValidViewport,
	assertWithinRoot,
	readJsonFile,
	sanitizeSlug,
	writeBinaryFile,
	writeJsonFile,
} from "./pathSafety.ts";
import { decodePng } from "./pngCodec.ts";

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
	const platform = assertValidPlatform(screen.scenario.platform);
	const viewport = assertValidViewport(variant.viewport);
	const theme = assertValidTheme(variant.theme);
	const publicRoot = assertWithinRoot(catalogRoot, "public");
	const sourceAbs = assertWithinRoot(publicRoot, variant.imagePath);
	const bytes = await readFile(sourceAbs);
	const filename = `${sanitizeSlug(screen.scenario.key)}__${viewport}__${theme}.png`;
	const relImagePath = join(platform, filename);
	const baselinesRoot = assertWithinRoot(catalogRoot, "data/baselines");
	await writeBinaryFile(baselinesRoot, relImagePath, bytes);
	const key = baselineEntryKey(screen.scenario.key, viewport, theme);
	baseline.entries[key] = {
		screenKey: screen.scenario.key,
		platform,
		viewport,
		theme,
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

function normalizeOptionalText(value: string | undefined): string | undefined {
	const trimmed = typeof value === "string" ? value.trim() : "";
	return trimmed || undefined;
}

function isSameProposalSlot(a: ProposalRecord, b: ProposalRecord): boolean {
	return (
		a.screenKey === b.screenKey &&
		a.viewport === b.viewport &&
		a.theme === b.theme &&
		a.title === b.title
	);
}

function buildProposalRecord(params: {
	id: string;
	platform: CatalogPlatform;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	relImagePath: string;
	options: RegisterProposalOptions;
}): ProposalRecord {
	const { id, platform, viewport, theme, relImagePath, options } = params;
	return {
		id,
		screenKey: options.screenKey,
		platform,
		viewport,
		theme,
		imagePath: relImagePath,
		title: normalizeOptionalText(options.title) ?? "Design exploration",
		author: normalizeOptionalText(options.author) ?? "Design",
		rationale: normalizeOptionalText(options.rationale) ?? "",
		createdAt: new Date().toISOString(),
		linearIssue: normalizeOptionalText(options.linearIssue),
		status: options.status ?? "review",
	};
}

export async function registerProposal(
	options: RegisterProposalOptions,
): Promise<{ proposal: ProposalRecord; manifest: CatalogManifest }> {
	const scenario = getScenarioByKey(options.screenKey);
	if (!scenario) {
		throw new Error(`Unknown scenario key: ${options.screenKey}`);
	}
	const viewport = assertValidViewport(options.viewport);
	const theme = assertValidTheme(options.theme);
	decodePng(options.imageBytes);

	const store: ProposalStore = (await readJsonFile<ProposalStore>(
		options.catalogRoot,
		"data/proposals/proposals.json",
	)) ?? { schemaVersion: 1, proposals: [] };

	const id = `prop-${randomUUID().slice(0, 8)}`;
	const filename = `${sanitizeSlug(id)}__${sanitizeSlug(options.screenKey)}__${viewport}__${theme}.png`;
	const relImagePath = join(scenario.platform, filename);
	const proposalsRoot = assertWithinRoot(options.catalogRoot, "data/proposals");
	await writeBinaryFile(proposalsRoot, relImagePath, options.imageBytes);

	const proposal = buildProposalRecord({
		id,
		platform: scenario.platform,
		viewport,
		theme,
		relImagePath,
		options,
	});
	store.proposals = [
		proposal,
		...store.proposals.filter((item) => !isSameProposalSlot(item, proposal)),
	];
	await writeJsonFile(
		options.catalogRoot,
		"data/proposals/proposals.json",
		store,
	);
	const manifest = await mergeCatalog({ catalogRoot: options.catalogRoot });
	return { proposal, manifest };
}
