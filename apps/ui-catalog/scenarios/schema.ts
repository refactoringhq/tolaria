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

export type InteractiveMountKind =
	| "component"
	| "app-shell"
	| "cloud-html"
	| "site-page"
	| "external";

export type ScreenAvailability = "live" | "missing" | "external" | "planned";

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

export const MOUNT_LABELS: Record<InteractiveMountKind, string> = {
	component: "Live Component",
	"app-shell": "Live App",
	"cloud-html": "Live Cloud HTML",
	"site-page": "Live Website",
	external: "External",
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

export interface RecentChangeRecord {
	commitSha: string;
	shortSha: string;
	date: string;
	subject: string;
	matchedFiles: string[];
}

export interface CloudDocFragmentEntry {
	screenKey: string;
	source: "web-cloud" | "web-email";
	relativeHtmlPath: string;
	generatedAt: string;
}

export interface CloudDocFragment {
	schemaVersion: 2;
	runner: "web-cloud";
	generatedAt: string;
	cloudCommitSha: string;
	webLockSha?: string;
	docs: CloudDocFragmentEntry[];
}

export interface LiveCloudHtmlPaths {
	light: string;
	dark: string;
	sha256: string;
	generatedAt: string;
	cloudCommitSha: string;
}

export interface CatalogScreenEntry {
	scenario: ScenarioDefinition;
	availability: ScreenAvailability;
	mountKind: InteractiveMountKind;
	cloudHtml?: LiveCloudHtmlPaths;
	siteRoute?: string;
	componentStoryIds: string[];
	recentChanges: RecentChangeRecord[];
	lastChangedAt?: string;
}

export interface PlatformSummary {
	totalScreens: number;
	liveScreens: number;
	externalScreens: number;
	missingScreens: number;
	recentlyChangedScreens: number;
	flowCount: number;
}

export interface CatalogManifest {
	schemaVersion: 2;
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
