import {
	type Dispatch,
	type SetStateAction,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import type {
	CatalogManifest,
	CatalogPlatform,
	CatalogScreenEntry,
	CatalogTheme,
	CatalogViewport,
} from "../../scenarios/schema.ts";
import {
	type CatalogRouteState,
	parseRouteSearch,
	serializeRouteSearch,
} from "./catalogRoute.ts";

export interface ProposalSubmission {
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	title: string;
	author: string;
	rationale: string;
	linearIssue?: string;
	imageBase64: string;
}

export interface CatalogAppState {
	manifest: CatalogManifest | null;
	loading: boolean;
	error: string | null;
	writable: boolean;
	route: CatalogRouteState;
	chromeTheme: CatalogTheme;
	localReviewed: Set<string>;
	toast: string | null;
	updateRoute: (patch: Partial<CatalogRouteState>) => void;
	toggleChromeTheme: () => void;
	notify: (message: string) => void;
	approveScreens: (
		keys: readonly string[],
		platform?: CatalogPlatform,
	) => Promise<void>;
	submitProposal: (submission: ProposalSubmission) => Promise<void>;
	refreshManifest: () => Promise<void>;
}

const REVIEWED_STORAGE_KEY = "tolaria-ui-catalog:reviewed-keys";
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

function readLocalReviewed(): Set<string> {
	try {
		const raw = window.localStorage.getItem(REVIEWED_STORAGE_KEY);
		if (!raw) return new Set();
		const parsed = JSON.parse(raw) as string[];
		return new Set(Array.isArray(parsed) ? parsed : []);
	} catch {
		return new Set();
	}
}

function writeLocalReviewed(keys: Set<string>): void {
	try {
		window.localStorage.setItem(
			REVIEWED_STORAGE_KEY,
			JSON.stringify([...keys]),
		);
	} catch {
		// Ignore private-mode storage errors.
	}
}

function applyChromeThemeDom(next: CatalogTheme): void {
	document.documentElement.dataset.theme = next;
	document.documentElement.classList.toggle("dark", next === "dark");
	try {
		window.localStorage.setItem(CHROME_THEME_KEY, next);
	} catch {
		// Ignore storage failures.
	}
}

async function fetchManifest(): Promise<CatalogManifest> {
	const response = await fetch(`./catalog-data/catalog.json?t=${Date.now()}`, {
		cache: "no-store",
	});
	if (!response.ok) {
		throw new Error(
			`Catalog data not found (HTTP ${response.status}). Run capture & merge first.`,
		);
	}
	return (await response.json()) as CatalogManifest;
}

async function probeWritable(): Promise<boolean> {
	try {
		const res = await fetch("/api/catalog/capabilities", { cache: "no-store" });
		if (!res.ok) return false;
		const body = (await res.json()) as { writable?: boolean };
		return body.writable === true;
	} catch {
		return false;
	}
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

export function applyLocalReviewedOverrides(
	manifest: CatalogManifest,
	localReviewed: Set<string>,
): CatalogManifest {
	if (localReviewed.size === 0) return manifest;
	const screens: CatalogScreenEntry[] = manifest.screens.map((entry) =>
		localReviewed.has(entry.scenario.key)
			? {
					...entry,
					hasChanges: false,
					changeStatus: "unchanged",
					maxDiffRatio: 0,
				}
			: entry,
	);
	return { ...manifest, screens };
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

async function postApprove(
	keys: readonly string[],
	platform?: CatalogPlatform,
): Promise<{ approvedVariants: number; manifest: CatalogManifest } | null> {
	const res = await fetch("/api/catalog/approve", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			screenKeys: keys.length > 0 ? keys : undefined,
			platform,
		}),
	});
	if (!res.ok) return null;
	return (await res.json()) as {
		approvedVariants: number;
		manifest: CatalogManifest;
	};
}

async function postProposal(
	submission: ProposalSubmission,
): Promise<CatalogManifest | null> {
	const res = await fetch("/api/catalog/propose", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(submission),
	});
	if (!res.ok) return null;
	const payload = (await res.json()) as { manifest: CatalogManifest };
	return payload.manifest;
}

function useReviewActions(params: {
	writable: boolean;
	localReviewed: Set<string>;
	setLocalReviewed: (next: Set<string>) => void;
	setRawManifest: (next: CatalogManifest) => void;
	updateRoute: (patch: Partial<CatalogRouteState>) => void;
	notify: (message: string) => void;
}) {
	const {
		writable,
		localReviewed,
		setLocalReviewed,
		setRawManifest,
		updateRoute,
		notify,
	} = params;

	const approveScreens = useCallback(
		async (keys: readonly string[], platform?: CatalogPlatform) => {
			if (!writable) {
				const next = new Set([...localReviewed, ...keys]);
				setLocalReviewed(next);
				writeLocalReviewed(next);
				notify(
					"Marked reviewed locally. Run pnpm ui-catalog:approve to persist.",
				);
				return;
			}
			const payload = await postApprove(keys, platform);
			if (!payload) {
				notify("Failed to approve baseline.");
				return;
			}
			setRawManifest(payload.manifest);
			notify(
				`Approved ${payload.approvedVariants} variant(s) as reviewed baseline.`,
			);
		},
		[writable, localReviewed, setLocalReviewed, setRawManifest, notify],
	);

	const submitProposal = useCallback(
		async (submission: ProposalSubmission) => {
			if (!writable) {
				notify(
					"Static mode: attach proposals via pnpm ui-catalog:propose CLI.",
				);
				return;
			}
			const nextManifest = await postProposal(submission);
			if (!nextManifest) {
				notify("Could not save proposal.");
				return;
			}
			setRawManifest(nextManifest);
			updateRoute({ version: "proposed", compare: "slider" });
			notify("Proposal attached and ready for comparison.");
		},
		[writable, setRawManifest, updateRoute, notify],
	);

	return { approveScreens, submitProposal };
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
	rawManifest: CatalogManifest | null,
): CatalogRouteState {
	const merged = { ...prev, ...patch };
	const shouldReconcile =
		Boolean(rawManifest) &&
		Boolean(patch.platform || patch.flowId) &&
		!patch.screenKey;
	if (!shouldReconcile || !rawManifest) return merged;
	return reconcileRouteWithManifest({ ...merged, screenKey: "" }, rawManifest);
}

function useCatalogLoader(
	setRoute: Dispatch<SetStateAction<CatalogRouteState>>,
) {
	const [rawManifest, setRawManifest] = useState<CatalogManifest | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [writable, setWritable] = useState(false);

	const refreshManifest = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const [loaded, canWrite] = await Promise.all([
				fetchManifest(),
				probeWritable(),
			]);
			setRawManifest(loaded);
			setWritable(canWrite);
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

	return {
		rawManifest,
		setRawManifest,
		loading,
		error,
		writable,
		refreshManifest,
	};
}

export function useCatalogState(): CatalogAppState {
	const [route, setRoute] = useState<CatalogRouteState>(() =>
		parseRouteSearch(window.location.search),
	);
	const [localReviewed, setLocalReviewed] =
		useState<Set<string>>(readLocalReviewed);
	const { chromeTheme, toggleChromeTheme } = useChromeThemeState();
	const { toast, notify } = useToastMessage();
	const loader = useCatalogLoader(setRoute);

	const updateRoute = useCallback(
		(patch: Partial<CatalogRouteState>) => {
			setRoute((prev) => {
				const next = mergeRoutePatch(prev, patch, loader.rawManifest);
				syncBrowserSearch(next);
				return next;
			});
		},
		[loader.rawManifest],
	);

	useEffect(() => {
		const onPopState = () => setRoute(parseRouteSearch(window.location.search));
		window.addEventListener("popstate", onPopState);
		return () => window.removeEventListener("popstate", onPopState);
	}, []);

	const { approveScreens, submitProposal } = useReviewActions({
		writable: loader.writable,
		localReviewed,
		setLocalReviewed,
		setRawManifest: loader.setRawManifest,
		updateRoute,
		notify,
	});

	const manifest = useMemo(
		() =>
			loader.rawManifest && !loader.writable
				? applyLocalReviewedOverrides(loader.rawManifest, localReviewed)
				: loader.rawManifest,
		[loader.rawManifest, loader.writable, localReviewed],
	);

	return {
		manifest,
		loading: loader.loading,
		error: loader.error,
		writable: loader.writable,
		route,
		chromeTheme,
		localReviewed,
		toast,
		updateRoute,
		toggleChromeTheme,
		notify,
		approveScreens,
		submitProposal,
		refreshManifest: loader.refreshManifest,
	};
}
