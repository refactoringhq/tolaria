import { useEffect } from "react";
import type { CatalogRouteState } from "./catalogRoute.ts";

interface KeyboardNavigationOptions {
	route: CatalogRouteState;
	orderedScreenKeys: readonly string[];
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onFocusSearch: () => void;
	onToggleShortcuts: () => void;
}

const STATIC_ROUTE_KEYS = new Map<string, Partial<CatalogRouteState>>([
	["1", { view: "flows" }],
	["2", { view: "screens" }],
	["3", { view: "components" }],
	["4", { view: "changes" }],
	["d", { platform: "desktop" }],
	["w", { platform: "web" }],
]);

const STEP_DELTAS = new Map<string, number>([
	["ArrowRight", 1],
	["j", 1],
	["ArrowLeft", -1],
	["k", -1],
]);

function hasModifier(event: KeyboardEvent): boolean {
	return event.metaKey || event.ctrlKey || event.altKey;
}

function isEditableTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const tag = target.tagName;
	return (
		tag === "INPUT" ||
		tag === "TEXTAREA" ||
		tag === "SELECT" ||
		target.isContentEditable
	);
}

function resolveAdjacentScreen(
	keys: readonly string[],
	currentKey: string,
	delta: number,
): string | null {
	if (keys.length === 0) return null;
	const idx = keys.indexOf(currentKey);
	if (idx < 0) return keys[0] ?? null;
	const nextIdx = Math.min(keys.length - 1, Math.max(0, idx + delta));
	return nextIdx === idx ? null : (keys[nextIdx] ?? null);
}

type ShortcutAction = (
	event: KeyboardEvent,
	options: KeyboardNavigationOptions,
) => void;

const ACTION_HANDLERS = new Map<string, ShortcutAction>([
	[
		"t",
		(_event, options) =>
			options.onUpdateRoute({
				theme: options.route.theme === "light" ? "dark" : "light",
			}),
	],
	[
		"i",
		(_event, options) =>
			options.onUpdateRoute({ inspect: !options.route.inspect }),
	],
	[
		"/",
		(event, options) => {
			event.preventDefault();
			options.onFocusSearch();
		},
	],
	[
		"?",
		(event, options) => {
			event.preventDefault();
			options.onToggleShortcuts();
		},
	],
]);

function handleFlowStep(
	event: KeyboardEvent,
	options: KeyboardNavigationOptions,
	delta: number,
): void {
	const target = resolveAdjacentScreen(
		options.orderedScreenKeys,
		options.route.screenKey,
		delta,
	);
	if (!target) return;
	event.preventDefault();
	options.onUpdateRoute({ screenKey: target });
}

function dispatchShortcut(
	event: KeyboardEvent,
	options: KeyboardNavigationOptions,
): void {
	const delta = STEP_DELTAS.get(event.key);
	if (delta !== undefined && options.route.view === "flows") {
		handleFlowStep(event, options, delta);
		return;
	}
	const routePatch = STATIC_ROUTE_KEYS.get(event.key);
	if (routePatch) {
		options.onUpdateRoute(routePatch);
		return;
	}
	const action = ACTION_HANDLERS.get(event.key);
	if (action) action(event, options);
}

export function useCatalogKeyboard(options: KeyboardNavigationOptions): void {
	const {
		route,
		orderedScreenKeys,
		onUpdateRoute,
		onFocusSearch,
		onToggleShortcuts,
	} = options;

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (hasModifier(event) || isEditableTarget(event.target)) return;
			dispatchShortcut(event, {
				route,
				orderedScreenKeys,
				onUpdateRoute,
				onFocusSearch,
				onToggleShortcuts,
			});
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		route,
		orderedScreenKeys,
		onUpdateRoute,
		onFocusSearch,
		onToggleShortcuts,
	]);
}
