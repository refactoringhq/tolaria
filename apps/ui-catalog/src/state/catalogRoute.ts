import type {
	CaptureSource,
	CatalogPlatform,
	CatalogScreenEntry,
	CatalogTheme,
	CatalogViewport,
	ScreenVersion,
} from "../../scenarios/schema.ts";

export type CatalogView = "flows" | "screens" | "changes";

export type CompareMode =
	| "single"
	| "slider"
	| "side-by-side"
	| "diff"
	| "onion";

export interface CatalogRouteState {
	platform: CatalogPlatform;
	view: CatalogView;
	flowId: string;
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	version: ScreenVersion;
	compare: CompareMode;
	search: string;
	sourceFilter: CaptureSource | "all";
}

export const DEFAULT_ROUTE: CatalogRouteState = {
	platform: "desktop",
	view: "flows",
	flowId: "",
	screenKey: "",
	viewport: "desktop",
	theme: "light",
	version: "current",
	compare: "single",
	search: "",
	sourceFilter: "all",
};

const VALID_PLATFORMS = new Set<CatalogPlatform>(["desktop", "web"]);
const VALID_VIEWS = new Set<CatalogView>(["flows", "screens", "changes"]);
const VALID_VIEWPORTS = new Set<CatalogViewport>([
	"desktop",
	"tablet",
	"phone",
]);
const VALID_THEMES = new Set<CatalogTheme>(["light", "dark"]);
const VALID_VERSIONS = new Set<ScreenVersion>([
	"current",
	"proposed",
	"previous",
]);
const VALID_COMPARES = new Set<CompareMode>([
	"single",
	"slider",
	"side-by-side",
	"diff",
	"onion",
]);
const VALID_SOURCES = new Set<CaptureSource | "all">([
	"all",
	"desktop-app",
	"desktop-native",
	"web-app",
	"web-cloud",
	"web-email",
	"web-site",
	"external",
	"planned",
]);

function readEnum<T extends string>(
	value: string | null,
	allowed: Set<T>,
	fallback: T,
): T {
	if (value && allowed.has(value as T)) return value as T;
	return fallback;
}

export function parseRouteSearch(search: string): CatalogRouteState {
	const params = new URLSearchParams(search);
	return {
		platform: readEnum(params.get("platform"), VALID_PLATFORMS, "desktop"),
		view: readEnum(params.get("view"), VALID_VIEWS, "flows"),
		flowId: params.get("flow") ?? "",
		screenKey: params.get("screen") ?? "",
		viewport: readEnum(params.get("viewport"), VALID_VIEWPORTS, "desktop"),
		theme: readEnum(params.get("theme"), VALID_THEMES, "light"),
		version: readEnum(params.get("version"), VALID_VERSIONS, "current"),
		compare: readEnum(params.get("compare"), VALID_COMPARES, "single"),
		search: params.get("q") ?? "",
		sourceFilter: readEnum(params.get("source"), VALID_SOURCES, "all"),
	};
}

function setOptionalParam(
	params: URLSearchParams,
	key: string,
	value: string,
	defaultValue: string,
): void {
	if (value && value !== defaultValue) {
		params.set(key, value);
	}
}

export function serializeRouteSearch(state: CatalogRouteState): string {
	const params = new URLSearchParams();
	params.set("platform", state.platform);
	params.set("view", state.view);
	setOptionalParam(params, "flow", state.flowId, "");
	setOptionalParam(params, "screen", state.screenKey, "");
	setOptionalParam(params, "viewport", state.viewport, "desktop");
	setOptionalParam(params, "theme", state.theme, "light");
	setOptionalParam(params, "version", state.version, "current");
	setOptionalParam(params, "compare", state.compare, "single");
	setOptionalParam(params, "q", state.search.trim(), "");
	setOptionalParam(params, "source", state.sourceFilter, "all");
	return `?${params.toString()}`;
}

export function buildPermanentUrl(
	state: CatalogRouteState,
	baseHref: string,
): string {
	const url = new URL(baseHref);
	url.search = serializeRouteSearch(state);
	url.hash = "";
	return url.toString();
}

export function buildAgentReference(
	entry: CatalogScreenEntry,
	state: CatalogRouteState,
	baseHref: string,
): string {
	const link = buildPermanentUrl(
		{
			...state,
			platform: entry.scenario.platform,
			view: "flows",
			flowId: entry.scenario.flowId,
			screenKey: entry.scenario.key,
		},
		baseHref,
	);
	const platformLabel =
		entry.scenario.platform === "desktop" ? "Tolaria Desktop" : "Tolaria Web";
	return `[${entry.scenario.key} · ${platformLabel} · ${state.viewport} · ${state.theme}](${link})`;
}
