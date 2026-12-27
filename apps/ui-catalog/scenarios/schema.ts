export type CatalogPlatform = "desktop" | "web";

export type CatalogViewport = "desktop" | "tablet" | "phone";

export type CatalogTheme = "light" | "dark";

export type CaptureSource =
	| "desktop-app"
	| "desktop-native"
	| "web-app"
	| "web-cloud"
	| "web-email"
	| "web-site"
	| "external"
	| "planned";

export type ScreenVersion = "current" | "proposed" | "previous";

export type DiffStatus =
	| "unchanged"
	| "changed"
	| "new"
	| "removed"
	| "missing";

export type ScreenAvailability =
	| "captured"
	| "partial"
	| "missing"
	| "external"
	| "planned";

export interface ViewportSpec {
	id: CatalogViewport;
	label: string;
	width: number;
	height: number;
}

export const VIEWPORT_SPECS: Record<CatalogViewport, ViewportSpec> = {
	desktop: { id: "desktop", label: "Desktop", width: 1440, height: 900 },
	tablet: { id: "tablet", label: "Tablet", width: 820, height: 1180 },
	phone: { id: "phone", label: "Phone", width: 393, height: 852 },
};

export const PLATFORM_LABELS: Record<CatalogPlatform, string> = {
	desktop: "Tolaria Desktop",
	web: "Tolaria Web",
};

export const SOURCE_LABELS: Record<CaptureSource, string> = {
	"desktop-app": "Desktop App",
	"desktop-native": "Desktop Native",
	"web-app": "Web App",
	"web-cloud": "Cloud Page",
	"web-email": "Email Template",
	"web-site": "Website",
	external: "External Handoff",
	planned: "Planned / Check",
};

export interface ScenarioDefinition {
	readonly key: string;
	readonly step: string;
	readonly title: string;
	readonly platform: CatalogPlatform;
	readonly flowId: string;
	readonly source: CaptureSource;
	readonly role?: string;
	readonly summary: string;
	readonly notes?: string;
	readonly viewports: readonly CatalogViewport[];
	readonly themes: readonly CatalogTheme[];
	readonly componentHints?: readonly string[];
	readonly referenceLabel?: string;
}

export interface FlowDefinition {
	readonly id: string;
	readonly order: number;
	readonly platform: CatalogPlatform;
	readonly title: string;
	readonly description: string;
	readonly category: string;
	readonly screenKeys: readonly string[];
}

export interface CaptureVariantRecord {
	viewport: CatalogViewport;
	theme: CatalogTheme;
	imagePath: string;
	width: number;
	height: number;
	sha256: string;
	capturedAt: string;
	source: CaptureSource;
	commitSha: string;
	cloudCommitSha?: string;
	webLockSha?: string;
	buildLabel?: string;
}

export interface CaptureFragmentEntry {
	screenKey: string;
	platform: CatalogPlatform;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	source: CaptureSource;
	relativeImagePath: string;
	width: number;
	height: number;
	capturedAt: string;
	notes?: string;
}

export interface CaptureFragment {
	schemaVersion: 1;
	runner: string;
	platform: CatalogPlatform;
	source: CaptureSource;
	generatedAt: string;
	commitSha: string;
	cloudCommitSha?: string;
	webLockSha?: string;
	buildLabel?: string;
	captures: CaptureFragmentEntry[];
}

export interface ChangedRegion {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface VariantDiffRecord {
	viewport: CatalogViewport;
	theme: CatalogTheme;
	status: DiffStatus;
	diffPixels: number;
	totalPixels: number;
	diffRatio: number;
	diffImagePath?: string;
	baselineImagePath?: string;
	baselineReviewedAt?: string;
	baselineCommitSha?: string;
	dimensionsChanged?: boolean;
	changedRegions?: ChangedRegion[];
}

export interface ProposalRecord {
	id: string;
	screenKey: string;
	platform: CatalogPlatform;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	imagePath: string;
	title: string;
	author: string;
	rationale: string;
	createdAt: string;
	linearIssue?: string;
	status: "draft" | "review" | "approved" | "implemented";
}

export interface BaselineVariantEntry {
	screenKey: string;
	platform: CatalogPlatform;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	imagePath: string;
	sha256: string;
	width: number;
	height: number;
	reviewedAt: string;
	commitSha: string;
}

export interface BaselineManifest {
	schemaVersion: 1;
	updatedAt: string;
	entries: Record<string, BaselineVariantEntry>;
}

export interface CatalogScreenEntry {
	scenario: ScenarioDefinition;
	availability: ScreenAvailability;
	current: Record<string, CaptureVariantRecord>;
	previous: Record<string, BaselineVariantEntry>;
	proposals: ProposalRecord[];
	diffs: Record<string, VariantDiffRecord>;
	hasChanges: boolean;
	maxDiffRatio: number;
	changeStatus: DiffStatus;
}

export interface PlatformSummary {
	totalScreens: number;
	capturedScreens: number;
	partialScreens: number;
	plannedOrExternalScreens: number;
	missingScreens: number;
	changedScreens: number;
	newScreens: number;
	flowCount: number;
}

export interface CatalogManifest {
	schemaVersion: 1;
	generatedAt: string;
	build: {
		tolariaSha: string;
		cloudSha?: string;
		webLockSha?: string;
		branch?: string;
		buildLabel?: string;
	};
	summary: {
		all: PlatformSummary;
		desktop: PlatformSummary;
		web: PlatformSummary;
	};
	flows: FlowDefinition[];
	screens: CatalogScreenEntry[];
}

const SCENARIO_KEY_PATTERN = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/u;

export function variantId(
	viewport: CatalogViewport,
	theme: CatalogTheme,
): string {
	return `${viewport}:${theme}`;
}

export function baselineEntryKey(
	screenKey: string,
	viewport: CatalogViewport,
	theme: CatalogTheme,
): string {
	return `${screenKey}::${variantId(viewport, theme)}`;
}

export function isValidScenarioKey(key: string): boolean {
	return SCENARIO_KEY_PATTERN.test(key);
}

const VALID_PLATFORMS = new Set<string>(["desktop", "web"]);
const VALID_VIEWPORTS = new Set<string>(["desktop", "tablet", "phone"]);
const VALID_THEMES = new Set<string>(["light", "dark"]);

export function assertValidPlatform(value: unknown): CatalogPlatform {
	if (typeof value !== "string" || !VALID_PLATFORMS.has(value)) {
		throw new Error(`Invalid catalog platform: ${String(value)}`);
	}
	return value as CatalogPlatform;
}

export function assertValidViewport(value: unknown): CatalogViewport {
	if (typeof value !== "string" || !VALID_VIEWPORTS.has(value)) {
		throw new Error(`Invalid catalog viewport: ${String(value)}`);
	}
	return value as CatalogViewport;
}

export function assertValidTheme(value: unknown): CatalogTheme {
	if (typeof value !== "string" || !VALID_THEMES.has(value)) {
		throw new Error(`Invalid catalog theme: ${String(value)}`);
	}
	return value as CatalogTheme;
}
