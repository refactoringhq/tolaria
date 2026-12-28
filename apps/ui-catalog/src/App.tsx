import { useMemo, useRef, useState } from "react";
import type {
	CatalogManifest,
	CatalogPlatform,
	CatalogScreenEntry,
	FlowDefinition,
} from "../scenarios/schema.ts";
import { CatalogHeader } from "./components/CatalogHeader.tsx";
import { ChangesReviewView } from "./components/ChangesReviewView.tsx";
import { FlowWalkthroughView } from "./components/FlowWalkthroughView.tsx";
import { ProposalModal } from "./components/ProposalModal.tsx";
import { ScreenGalleryView } from "./components/ScreenGalleryView.tsx";
import { ShortcutsModal } from "./components/ShortcutsModal.tsx";
import { useCatalogKeyboard } from "./state/useCatalogKeyboard.ts";
import {
	type CatalogAppState,
	useCatalogState,
} from "./state/useCatalogState.ts";

interface DerivedCatalogView {
	filteredScreens: CatalogScreenEntry[];
	screenMap: Map<string, CatalogScreenEntry>;
	platformFlows: FlowDefinition[];
	orderedScreenKeys: string[];
	activeScreen: CatalogScreenEntry | undefined;
	desktopChanges: number;
	webChanges: number;
	platformChangedScreens: CatalogScreenEntry[];
}

function matchesSearch(entry: CatalogScreenEntry, query: string): boolean {
	if (!query) return true;
	const needle = query.toLowerCase();
	const fields = [
		entry.scenario.title,
		entry.scenario.key,
		entry.scenario.summary,
		entry.scenario.role ?? "",
	];
	return fields.some((field) => field.toLowerCase().includes(needle));
}

function countChanges(
	manifest: CatalogManifest,
	platform: CatalogPlatform,
): number {
	return manifest.screens.filter(
		(item) => item.scenario.platform === platform && item.hasChanges,
	).length;
}

function deriveCatalogView(
	manifest: CatalogManifest,
	state: CatalogAppState,
): DerivedCatalogView {
	const platformScreens = manifest.screens.filter(
		(entry) => entry.scenario.platform === state.route.platform,
	);
	const filteredScreens = platformScreens.filter((entry) =>
		matchesSearch(entry, state.route.search.trim()),
	);
	const screenMap = new Map<string, CatalogScreenEntry>(
		filteredScreens.map((entry) => [entry.scenario.key, entry]),
	);
	const platformFlows = manifest.flows
		.filter((flow) => flow.platform === state.route.platform)
		.map((flow) => ({
			...flow,
			screenKeys: flow.screenKeys.filter((key) => screenMap.has(key)),
		}))
		.filter((flow) => flow.screenKeys.length > 0);
	const orderedScreenKeys = platformFlows.flatMap((flow) => flow.screenKeys);
	const activeScreen =
		screenMap.get(state.route.screenKey) ??
		screenMap.get(orderedScreenKeys[0] ?? "");

	return {
		filteredScreens,
		screenMap,
		platformFlows,
		orderedScreenKeys,
		activeScreen,
		desktopChanges: countChanges(manifest, "desktop"),
		webChanges: countChanges(manifest, "web"),
		platformChangedScreens: platformScreens.filter((entry) => entry.hasChanges),
	};
}

function CatalogActiveView({
	state,
	derived,
	onOpenProposal,
}: {
	state: CatalogAppState;
	derived: DerivedCatalogView;
	onOpenProposal: () => void;
}) {
	if (state.route.view === "screens") {
		return (
			<ScreenGalleryView
				flows={derived.platformFlows}
				screens={derived.filteredScreens}
				route={state.route}
				onUpdateRoute={state.updateRoute}
				onOpenScreen={(entry) =>
					state.updateRoute({
						view: "flows",
						platform: entry.scenario.platform,
						flowId: entry.scenario.flowId,
						screenKey: entry.scenario.key,
					})
				}
			/>
		);
	}
	if (state.route.view === "changes") {
		return (
			<ChangesReviewView
				platform={state.route.platform}
				changedScreens={derived.platformChangedScreens}
				route={state.route}
				onUpdateRoute={state.updateRoute}
				onNotify={state.notify}
				onApproveScreens={state.approveScreens}
				onOpenProposalModal={onOpenProposal}
			/>
		);
	}
	return (
		<FlowWalkthroughView
			flows={derived.platformFlows}
			screenMap={derived.screenMap}
			activeScreen={derived.activeScreen}
			orderedScreenKeys={derived.orderedScreenKeys}
			route={state.route}
			onUpdateRoute={state.updateRoute}
			onNotify={state.notify}
			onApproveScreen={(key) =>
				void state.approveScreens([key], state.route.platform)
			}
			onOpenProposalModal={onOpenProposal}
		/>
	);
}

function CatalogErrorState({ message }: { message: string }) {
	return (
		<div className="flex h-full items-center justify-center p-6">
			<div className="catalog-card-inset max-w-md space-y-2 rounded-xl p-6 text-center">
				<h1 className="text-base font-semibold text-[var(--text-heading)]">
					Catalog data unavailable
				</h1>
				<p className="text-xs text-[var(--text-secondary)]">{message}</p>
			</div>
		</div>
	);
}

export function App() {
	const state = useCatalogState();
	const searchInputRef = useRef<HTMLInputElement | null>(null);
	const [shortcutsOpen, setShortcutsOpen] = useState(false);
	const [proposalOpen, setProposalOpen] = useState(false);

	const derived = useMemo(
		() => (state.manifest ? deriveCatalogView(state.manifest, state) : null),
		[state],
	);

	useCatalogKeyboard({
		route: state.route,
		orderedScreenKeys: derived?.orderedScreenKeys ?? [],
		onUpdateRoute: state.updateRoute,
		onFocusSearch: () => searchInputRef.current?.focus(),
		onToggleShortcuts: () => setShortcutsOpen((open) => !open),
	});

	if (state.loading) {
		return (
			<div className="flex h-full items-center justify-center text-sm text-[var(--text-secondary)]">
				Loading Tolaria UI Catalog…
			</div>
		);
	}

	if (state.error) {
		return <CatalogErrorState message={state.error} />;
	}
	if (!state.manifest || !derived) {
		return (
			<CatalogErrorState message="Run pnpm ui-catalog:merge to build catalog.json." />
		);
	}

	return (
		<div className="flex h-full flex-col overflow-hidden bg-[var(--surface-sidebar)] text-[var(--text-primary)]">
			<CatalogHeader
				manifest={state.manifest}
				route={state.route}
				chromeTheme={state.chromeTheme}
				desktopChanges={derived.desktopChanges}
				webChanges={derived.webChanges}
				searchInputRef={searchInputRef}
				onUpdateRoute={state.updateRoute}
				onToggleChromeTheme={state.toggleChromeTheme}
				onOpenShortcuts={() => setShortcutsOpen(true)}
			/>

			<CatalogActiveView
				state={state}
				derived={derived}
				onOpenProposal={() => setProposalOpen(true)}
			/>

			<ProposalModal
				open={proposalOpen}
				entry={derived.activeScreen}
				viewport={state.route.viewport}
				theme={state.route.theme}
				writable={state.writable}
				onOpenChange={setProposalOpen}
				onSubmit={state.submitProposal}
			/>

			<ShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

			{state.toast && (
				<div
					role="status"
					className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[var(--border-default)] bg-[var(--surface-app)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] shadow-lg"
				>
					{state.toast}
				</div>
			)}
		</div>
	);
}
