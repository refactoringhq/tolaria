import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useEffect,
	useState,
} from "react";
import type { CatalogManifest, CatalogTheme } from "../../scenarios/schema.ts";
import {
	type CatalogRouteState,
	parseRouteSearch,
	serializeRouteSearch,
} from "./catalogRoute.ts";

export interface CatalogAppState {
	manifest: CatalogManifest | null;
	loading: boolean;
	error: string | null;
	route: CatalogRouteState;
	chromeTheme: CatalogTheme;
	toast: string | null;
	updateRoute: (patch: Partial<CatalogRouteState>) => void;
	toggleChromeTheme: () => void;
	notify: (message: string) => void;
	refreshManifest: () => Promise<void>;
}

const CHROME_THEME_KEY = "tolaria-ui-catalog:chrome-theme";

function readInitialChromeTheme(): CatalogTheme {
	try {
		const saved = window.localStorage.getItem(CHROME_THEME_KEY);
		if (saved === "dark" || saved === "light") return saved;
	} catch {
		return "light";
	}
	return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function applyChromeThemeDom(next: CatalogTheme): void {
	document.documentElement.dataset.theme = next;
	document.documentElement.classList.toggle("dark", next === "dark");
	try {
		window.localStorage.setItem(CHROME_THEME_KEY, next);
	} catch {
		// Ignore private-mode storage errors.
	}
}

async function fetchManifest(): Promise<CatalogManifest> {
	const response = await fetch(`./catalog-data/catalog.json?t=${Date.now()}`, {
		cache: "no-store",
	});
	if (!response.ok) {
		throw new Error(
			`Catalog manifest not found (HTTP ${response.status}). Run pnpm ui-catalog:merge first.`,
		);
	}
	return (await response.json()) as CatalogManifest;
}

function reconcileRouteWithManifest(
	route: CatalogRouteState,
	manifest: CatalogManifest,
): CatalogRouteState {
	const screen = manifest.screens.find(
		(item) => item.scenario.key === route.screenKey,
	);
	if (screen) {
		return {
			...route,
			platform: screen.scenario.platform,
			flowId: screen.scenario.flowId,
		};
	}
	const platformFlows = manifest.flows.filter(
		(flow) => flow.platform === route.platform,
	);
	const chosenFlow =
		platformFlows.find((flow) => flow.id === route.flowId) ?? platformFlows[0];
	return {
		...route,
		flowId: chosenFlow?.id ?? "",
		screenKey: chosenFlow?.screenKeys[0] ?? "",
	};
}

function syncBrowserSearch(next: CatalogRouteState): void {
	const nextSearch = serializeRouteSearch(next);
	if (window.location.search !== nextSearch) {
		window.history.replaceState(null, "", nextSearch);
	}
}

function useToastMessage(): {
	toast: string | null;
	notify: (message: string) => void;
} {
	const [toast, setToast] = useState<string | null>(null);
	const notify = useCallback((message: string) => setToast(message), []);
	useEffect(() => {
		if (!toast) return;
		const timer = window.setTimeout(() => setToast(null), 3200);
		return () => window.clearTimeout(timer);
	}, [toast]);
	return { toast, notify };
}

function useChromeThemeState(): {
	chromeTheme: CatalogTheme;
	toggleChromeTheme: () => void;
} {
	const [chromeTheme, setChromeTheme] = useState<CatalogTheme>(
		readInitialChromeTheme,
	);
	const toggleChromeTheme = useCallback(() => {
		setChromeTheme((prev) => {
			const next: CatalogTheme = prev === "dark" ? "light" : "dark";
			applyChromeThemeDom(next);
			return next;
		});
	}, []);
	return { chromeTheme, toggleChromeTheme };
}

function mergeRoutePatch(
	prev: CatalogRouteState,
	patch: Partial<CatalogRouteState>,
	manifest: CatalogManifest | null,
): CatalogRouteState {
	const merged = { ...prev, ...patch };
	const shouldReconcile =
		Boolean(manifest) &&
		Boolean(patch.platform || patch.flowId) &&
		!patch.screenKey;
	if (!shouldReconcile || !manifest) return merged;
	return reconcileRouteWithManifest({ ...merged, screenKey: "" }, manifest);
}

function useCatalogLoader(
	setRoute: Dispatch<SetStateAction<CatalogRouteState>>,
) {
	const [manifest, setManifest] = useState<CatalogManifest | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refreshManifest = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const loaded = await fetchManifest();
			setManifest(loaded);
			setRoute((prev) => {
				const reconciled = reconcileRouteWithManifest(prev, loaded);
				syncBrowserSearch(reconciled);
				return reconciled;
			});
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setLoading(false);
		}
	}, [setRoute]);

	useEffect(() => {
		void refreshManifest();
	}, [refreshManifest]);

	return { manifest, loading, error, refreshManifest };
}

export function useCatalogState(): CatalogAppState {
	const [route, setRoute] = useState<CatalogRouteState>(() =>
		parseRouteSearch(window.location.search),
	);
	const { chromeTheme, toggleChromeTheme } = useChromeThemeState();
	const { toast, notify } = useToastMessage();
	const loader = useCatalogLoader(setRoute);

	const updateRoute = useCallback(
		(patch: Partial<CatalogRouteState>) => {
			setRoute((prev) => {
				const next = mergeRoutePatch(prev, patch, loader.manifest);
				syncBrowserSearch(next);
				return next;
			});
		},
		[loader.manifest],
	);

	useEffect(() => {
		const onPopState = () => setRoute(parseRouteSearch(window.location.search));
		window.addEventListener("popstate", onPopState);
		return () => window.removeEventListener("popstate", onPopState);
	}, []);

	return {
		manifest: loader.manifest,
		loading: loader.loading,
		error: loader.error,
		route,
		chromeTheme,
		toast,
		updateRoute,
		toggleChromeTheme,
		notify,
		refreshManifest: loader.refreshManifest,
	};
}
