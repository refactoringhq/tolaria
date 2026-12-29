import type {
	CatalogScreenEntry,
	CatalogTheme,
} from "../../scenarios/schema.ts";

export interface LiveFrameSpec {
	src: string;
	sandbox: string;
	isSandboxApp: boolean;
	title: string;
	isEmail?: boolean;
}

function resolveCloudFrame(
	entry: CatalogScreenEntry,
	theme: CatalogTheme,
): LiveFrameSpec | null {
	const path =
		theme === "dark" ? entry.cloudHtml?.dark : entry.cloudHtml?.light;
	if (!path) return null;
	return {
		src: `./${path}`,
		sandbox: "",
		isSandboxApp: false,
		title: entry.scenario.title,
		isEmail: entry.scenario.source === "web-email",
	};
}

function resolveSiteFrame(entry: CatalogScreenEntry): LiveFrameSpec | null {
	if (!entry.siteRoute) return null;
	return {
		src: `./${entry.siteRoute}`,
		sandbox: "allow-scripts allow-same-origin",
		isSandboxApp: false,
		title: entry.scenario.title,
	};
}

function resolveSandboxFrame(
	entry: CatalogScreenEntry,
	theme: CatalogTheme,
): LiveFrameSpec {
	const params = new URLSearchParams({
		scenario: entry.scenario.key,
		theme,
	});
	return {
		src: `./sandbox.html?${params.toString()}`,
		sandbox: "allow-scripts allow-same-origin allow-forms allow-popups",
		isSandboxApp: true,
		title: entry.scenario.title,
	};
}

export function resolveLiveFrameForScreen(
	entry: CatalogScreenEntry,
	theme: CatalogTheme,
): LiveFrameSpec | null {
	if (entry.availability === "external" || entry.availability === "planned") {
		return null;
	}
	if (entry.mountKind === "cloud-html") return resolveCloudFrame(entry, theme);
	if (entry.mountKind === "site-page") return resolveSiteFrame(entry);
	return resolveSandboxFrame(entry, theme);
}

export function resolveLiveFrameForComponent(
	componentId: string,
	title: string,
	theme: CatalogTheme,
): LiveFrameSpec {
	const params = new URLSearchParams({ component: componentId, theme });
	return {
		src: `./sandbox.html?${params.toString()}`,
		sandbox: "allow-scripts allow-same-origin allow-forms allow-popups",
		isSandboxApp: true,
		title,
	};
}
