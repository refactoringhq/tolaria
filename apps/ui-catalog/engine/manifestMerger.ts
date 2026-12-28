import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ALL_FLOWS, ALL_SCENARIOS } from "../scenarios/registry.ts";
import {
	type BaselineManifest,
	type BaselineVariantEntry,
	baselineEntryKey,
	type CaptureFragment,
	type CaptureFragmentEntry,
	type CaptureVariantRecord,
	type CatalogManifest,
	type CatalogScreenEntry,
	type ProposalRecord,
	type ScenarioDefinition,
	type VariantDiffRecord,
	variantId,
} from "../scenarios/schema.ts";
import {
	assertValidPlatform,
	assertValidTheme,
	assertValidViewport,
	assertWithinRoot,
	readJsonFile,
	sanitizeSlug,
	sha256Buffer,
	writeBinaryFile,
	writeJsonFile,
} from "./pathSafety.ts";
import { diffRgbaImages } from "./pixelDiff.ts";
import { decodePng, encodePng } from "./pngCodec.ts";
import {
	computeAvailability,
	computeScreenChangeStatus,
	summarizePlatform,
} from "./summaryBuilder.ts";

export interface MergeCatalogOptions {
	catalogRoot: string;
	tolariaSha?: string;
	branch?: string;
	buildLabel?: string;
	diffThreshold?: number;
}

interface ProposalStore {
	schemaVersion: 1;
	proposals: ProposalRecord[];
}

interface LoadedFragment {
	dirName: string;
	fragment: CaptureFragment;
}

interface CopiedCapture {
	record: CaptureVariantRecord;
	bytes: Buffer;
}

interface IngestedCaptures {
	byScreen: Map<string, Map<string, CopiedCapture>>;
	tolariaSha: string;
	cloudSha?: string;
	webLockSha?: string;
}

interface VariantDiffInput {
	catalogRoot: string;
	screenKey: string;
	platform: string;
	currentRecord: CaptureVariantRecord;
	currentBytes: Buffer;
	baselineEntry: BaselineVariantEntry | undefined;
	threshold: number;
}

async function loadFragments(catalogRoot: string): Promise<LoadedFragment[]> {
	const fragmentsRoot = assertWithinRoot(catalogRoot, "data/fragments");
	let entries: string[];
	try {
		entries = (await readdir(fragmentsRoot)).sort();
	} catch {
		return [];
	}
	const loaded: LoadedFragment[] = [];
	for (const dirName of entries) {
		const fragment = await readJsonFile<CaptureFragment>(
			catalogRoot,
			join("data/fragments", dirName, "fragment.json"),
		);
		if (fragment && fragment.schemaVersion === 1) {
			loaded.push({ dirName, fragment });
		}
	}
	return loaded;
}

async function copyCaptureAsset(params: {
	catalogRoot: string;
	dirName: string;
	fragment: CaptureFragment;
	entry: CaptureFragmentEntry;
}): Promise<CopiedCapture> {
	const { catalogRoot, dirName, fragment, entry } = params;
	const platform = assertValidPlatform(entry.platform);
	const viewport = assertValidViewport(entry.viewport);
	const theme = assertValidTheme(entry.theme);
	const fragmentRoot = assertWithinRoot(
		catalogRoot,
		join("data/fragments", dirName),
	);
	const bytes = await readFile(
		assertWithinRoot(fragmentRoot, entry.relativeImagePath),
	);
	const filename = `${sanitizeSlug(entry.screenKey)}__${viewport}__${theme}.png`;
	const publicRel = join("current", platform, filename);
	await writeBinaryFile(
		catalogRoot,
		join("public/catalog-data", publicRel),
		bytes,
	);
	return {
		bytes,
		record: {
			viewport,
			theme,
			imagePath: `catalog-data/${publicRel}`,
			width: entry.width,
			height: entry.height,
			sha256: sha256Buffer(bytes),
			capturedAt: entry.capturedAt,
			source: entry.source,
			commitSha: fragment.commitSha,
			cloudCommitSha: fragment.cloudCommitSha,
			webLockSha: fragment.webLockSha,
			buildLabel: fragment.buildLabel,
		},
	};
}

async function ingestFragments(
	catalogRoot: string,
	initialSha: string,
): Promise<IngestedCaptures> {
	const fragments = await loadFragments(catalogRoot);
	const byScreen = new Map<string, Map<string, CopiedCapture>>();
	let tolariaSha = initialSha;
	let cloudSha: string | undefined;
	let webLockSha: string | undefined;

	for (const { dirName, fragment } of fragments) {
		if (fragment.commitSha && tolariaSha === "local") {
			tolariaSha = fragment.commitSha;
		}
		if (fragment.cloudCommitSha) cloudSha = fragment.cloudCommitSha;
		if (fragment.webLockSha) webLockSha = fragment.webLockSha;

		for (const entry of fragment.captures) {
			const copied = await copyCaptureAsset({
				catalogRoot,
				dirName,
				fragment,
				entry,
			});
			const variants = byScreen.get(entry.screenKey) ?? new Map();
			variants.set(variantId(entry.viewport, entry.theme), copied);
			byScreen.set(entry.screenKey, variants);
		}
	}
	return { byScreen, tolariaSha, cloudSha, webLockSha };
}

async function loadBaselineAsset(
	catalogRoot: string,
	entry: BaselineVariantEntry,
): Promise<{ publicPath: string; bytes: Buffer } | null> {
	try {
		const platform = assertValidPlatform(entry.platform);
		const viewport = assertValidViewport(entry.viewport);
		const theme = assertValidTheme(entry.theme);
		const baselinesRoot = assertWithinRoot(catalogRoot, "data/baselines");
		const sourceAbs = assertWithinRoot(baselinesRoot, entry.imagePath);
		const bytes = await readFile(sourceAbs);
		const filename = `${sanitizeSlug(entry.screenKey)}__${viewport}__${theme}.png`;
		const publicRel = join("baselines", platform, filename);
		await writeBinaryFile(
			catalogRoot,
			join("public/catalog-data", publicRel),
			bytes,
		);
		return { publicPath: `catalog-data/${publicRel}`, bytes };
	} catch {
		return null;
	}
}

function buildNewVariantDiff(record: CaptureVariantRecord): VariantDiffRecord {
	return {
		viewport: record.viewport,
		theme: record.theme,
		status: "new",
		diffPixels: 0,
		totalPixels: record.width * record.height,
		diffRatio: 0,
	};
}

function buildUnchangedDiff(
	record: CaptureVariantRecord,
	baselineEntry: BaselineVariantEntry,
	baselinePublicPath: string,
): VariantDiffRecord {
	return {
		viewport: record.viewport,
		theme: record.theme,
		status: "unchanged",
		diffPixels: 0,
		totalPixels: record.width * record.height,
		diffRatio: 0,
		baselineImagePath: baselinePublicPath,
		baselineReviewedAt: baselineEntry.reviewedAt,
		baselineCommitSha: baselineEntry.commitSha,
	};
}

async function computePixelDiffRecord(
	input: VariantDiffInput,
	baselineEntry: BaselineVariantEntry,
	baselineLoaded: { publicPath: string; bytes: Buffer },
): Promise<VariantDiffRecord> {
	const { catalogRoot, screenKey, platform, currentRecord, currentBytes } =
		input;
	const result = diffRgbaImages(
		decodePng(baselineLoaded.bytes),
		decodePng(currentBytes),
		{ threshold: input.threshold },
	);
	const isChanged = result.diffPixels > 0 || result.dimensionsChanged;
	let diffImagePath: string | undefined;
	if (isChanged) {
		const diffName = `${sanitizeSlug(screenKey)}__${currentRecord.viewport}__${currentRecord.theme}.png`;
		const diffRel = join("diffs", platform, diffName);
		await writeBinaryFile(
			catalogRoot,
			join("public/catalog-data", diffRel),
			encodePng(result.diffImage),
		);
		diffImagePath = `catalog-data/${diffRel}`;
	}
	return {
		viewport: currentRecord.viewport,
		theme: currentRecord.theme,
		status: isChanged ? "changed" : "unchanged",
		diffPixels: result.diffPixels,
		totalPixels: result.totalPixels,
		diffRatio: result.diffRatio,
		diffImagePath,
		baselineImagePath: baselineLoaded.publicPath,
		baselineReviewedAt: baselineEntry.reviewedAt,
		baselineCommitSha: baselineEntry.commitSha,
		dimensionsChanged: result.dimensionsChanged,
		changedRegions: result.changedRegions,
	};
}

async function computeVariantDiff(input: VariantDiffInput): Promise<{
	diff: VariantDiffRecord;
	previous?: BaselineVariantEntry;
}> {
	const { catalogRoot, currentRecord, baselineEntry } = input;
	if (!baselineEntry) {
		return { diff: buildNewVariantDiff(currentRecord) };
	}
	const baselineLoaded = await loadBaselineAsset(catalogRoot, baselineEntry);
	if (!baselineLoaded) {
		return { diff: buildNewVariantDiff(currentRecord) };
	}
	const previous: BaselineVariantEntry = {
		...baselineEntry,
		imagePath: baselineLoaded.publicPath,
	};
	if (baselineEntry.sha256 === currentRecord.sha256) {
		return {
			previous,
			diff: buildUnchangedDiff(
				currentRecord,
				baselineEntry,
				baselineLoaded.publicPath,
			),
		};
	}
	const diff = await computePixelDiffRecord(
		input,
		baselineEntry,
		baselineLoaded,
	);
	return { previous, diff };
}

async function copyProposals(
	catalogRoot: string,
): Promise<Map<string, ProposalRecord[]>> {
	const store = await readJsonFile<ProposalStore>(
		catalogRoot,
		"data/proposals/proposals.json",
	);
	const grouped = new Map<string, ProposalRecord[]>();
	if (!store) return grouped;
	const proposalsRoot = assertWithinRoot(catalogRoot, "data/proposals");
	for (const proposal of store.proposals) {
		const platform = assertValidPlatform(proposal.platform);
		const srcAbs = assertWithinRoot(proposalsRoot, proposal.imagePath);
		const bytes = await readFile(srcAbs);
		const filename = `${sanitizeSlug(proposal.id)}__${sanitizeSlug(proposal.screenKey)}.png`;
		const publicRel = join("proposals", platform, filename);
		await writeBinaryFile(
			catalogRoot,
			join("public/catalog-data", publicRel),
			bytes,
		);
		const list = grouped.get(proposal.screenKey) ?? [];
		list.push({
			...proposal,
			platform,
			imagePath: `catalog-data/${publicRel}`,
		});
		grouped.set(proposal.screenKey, list);
	}
	return grouped;
}

async function buildScreenEntry(params: {
	catalogRoot: string;
	scenario: ScenarioDefinition;
	captures: Map<string, CopiedCapture> | undefined;
	baselineMap: Map<string, BaselineVariantEntry>;
	proposals: ProposalRecord[];
	threshold: number;
}): Promise<CatalogScreenEntry> {
	const { catalogRoot, scenario, captures, baselineMap, proposals, threshold } =
		params;
	const current: Record<string, CaptureVariantRecord> = {};
	const previous: Record<string, BaselineVariantEntry> = {};
	const diffs: Record<string, VariantDiffRecord> = {};

	for (const [vKey, { record, bytes }] of captures?.entries() ?? []) {
		current[vKey] = record;
		const bKey = baselineEntryKey(scenario.key, record.viewport, record.theme);
		const outcome = await computeVariantDiff({
			catalogRoot,
			screenKey: scenario.key,
			platform: scenario.platform,
			currentRecord: record,
			currentBytes: bytes,
			baselineEntry: baselineMap.get(bKey),
			threshold,
		});
		diffs[vKey] = outcome.diff;
		if (outcome.previous) previous[vKey] = outcome.previous;
	}

	const availability = computeAvailability(
		scenario,
		Object.keys(current).length,
	);
	const changeSummary = computeScreenChangeStatus(diffs);
	return {
		scenario,
		availability,
		current,
		previous,
		proposals,
		diffs,
		hasChanges: changeSummary.hasChanges,
		maxDiffRatio: changeSummary.maxDiffRatio,
		changeStatus: changeSummary.status,
	};
}

export async function mergeCatalog(
	options: MergeCatalogOptions,
): Promise<CatalogManifest> {
	const { catalogRoot, diffThreshold = 0.1 } = options;
	const ingested = await ingestFragments(
		catalogRoot,
		options.tolariaSha ?? "local",
	);
	const baseline = (await readJsonFile<BaselineManifest>(
		catalogRoot,
		"data/baselines/baseline.json",
	)) ?? { schemaVersion: 1, updatedAt: "", entries: {} };
	const baselineMap = new Map<string, BaselineVariantEntry>(
		Object.entries(baseline.entries),
	);
	const proposalsByKey = await copyProposals(catalogRoot);

	const screens: CatalogScreenEntry[] = [];
	for (const scenario of ALL_SCENARIOS) {
		screens.push(
			await buildScreenEntry({
				catalogRoot,
				scenario,
				captures: ingested.byScreen.get(scenario.key),
				baselineMap,
				proposals: proposalsByKey.get(scenario.key) ?? [],
				threshold: diffThreshold,
			}),
		);
	}

	const manifest: CatalogManifest = {
		schemaVersion: 1,
		generatedAt: new Date().toISOString(),
		build: {
			tolariaSha: ingested.tolariaSha,
			cloudSha: ingested.cloudSha,
			webLockSha: ingested.webLockSha,
			branch: options.branch,
			buildLabel: options.buildLabel,
		},
		summary: {
			all: summarizePlatform(screens, ALL_FLOWS),
			desktop: summarizePlatform(screens, ALL_FLOWS, "desktop"),
			web: summarizePlatform(screens, ALL_FLOWS, "web"),
		},
		flows: [...ALL_FLOWS],
		screens,
	};

	await writeJsonFile(
		catalogRoot,
		"public/catalog-data/catalog.json",
		manifest,
	);
	return manifest;
}
