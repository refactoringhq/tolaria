import { ArrowLeft, ArrowRight, UserCircle } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import type {
	CatalogScreenEntry,
	FlowDefinition,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { useSandboxConnection } from "../state/useSandboxConnection.ts";
import { FlowFilmstrip, FlowSidebarList } from "./FlowSidebar.tsx";
import { InspectDrawer } from "./InspectDrawer.tsx";
import { LiveStage } from "./LiveStage.tsx";
import { resolveLiveFrameForScreen } from "./liveFrameResolver.ts";
import { LiveMountPill, SourcePill } from "./StatusPills.tsx";
import { VariantToolbar } from "./VariantToolbar.tsx";

interface FlowWalkthroughViewProps {
	flows: readonly FlowDefinition[];
	screenMap: Map<string, CatalogScreenEntry>;
	activeScreen: CatalogScreenEntry | undefined;
	orderedScreenKeys: readonly string[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onNotify: (message: string) => void;
	onOpenComponent: (componentId: string) => void;
}

function StepNarrativeHeader({
	entry,
	prevKey,
	nextKey,
	onStep,
}: {
	entry: CatalogScreenEntry;
	prevKey: string | undefined;
	nextKey: string | undefined;
	onStep: (key: string) => void;
}) {
	return (
		<div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
			<div className="min-w-0 flex-1 space-y-1">
				<div className="flex flex-wrap items-center gap-2">
					<span className="catalog-mono rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
						{entry.scenario.step}
					</span>
					<h1 className="text-base font-semibold text-[var(--text-heading)]">
						{entry.scenario.title}
					</h1>
					<SourcePill source={entry.scenario.source} />
					<LiveMountPill
						availability={entry.availability}
						mountKind={entry.mountKind}
					/>
					{entry.scenario.role && (
						<span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
							<UserCircle size={13} />
							{entry.scenario.role}
						</span>
					)}
				</div>
				<p className="text-xs leading-relaxed text-[var(--text-secondary)]">
					{entry.scenario.summary}
				</p>
				{entry.scenario.notes && (
					<p className="text-[11px] text-[var(--text-muted)]">
						Note: {entry.scenario.notes}
					</p>
				)}
			</div>
			<div className="flex items-center gap-1 shrink-0">
				<Button
					type="button"
					variant="outline"
					size="xs"
					disabled={!prevKey}
					aria-label="Previous step"
					onClick={() => prevKey && onStep(prevKey)}
				>
					<ArrowLeft size={13} />
					<span>Prev</span>
				</Button>
				<Button
					type="button"
					variant="outline"
					size="xs"
					disabled={!nextKey}
					aria-label="Next step"
					onClick={() => nextKey && onStep(nextKey)}
				>
					<span>Next</span>
					<ArrowRight size={13} />
				</Button>
			</div>
		</div>
	);
}

function selectRouteForTarget(
	target: CatalogScreenEntry | undefined,
	flowId: string,
	screenKey: string,
	route: CatalogRouteState,
): Partial<CatalogRouteState> {
	const viewport =
		target && !target.scenario.viewports.includes(route.viewport)
			? target.scenario.viewports[0]
			: route.viewport;
	const theme =
		target && !target.scenario.themes.includes(route.theme)
			? target.scenario.themes[0]
			: route.theme;
	return { flowId, screenKey, viewport, theme };
}

function findNeighbors(keys: readonly string[], key: string | undefined) {
	const idx = key ? keys.indexOf(key) : -1;
	return {
		prevKey: idx > 0 ? keys[idx - 1] : undefined,
		nextKey: idx >= 0 ? keys[idx + 1] : undefined,
	};
}

function ActiveScreenPane({
	activeScreen,
	activeFlow,
	screenMap,
	orderedScreenKeys,
	route,
	onUpdateRoute,
	onNotify,
	onOpenComponent,
}: {
	activeScreen: CatalogScreenEntry;
	activeFlow: FlowDefinition | undefined;
	screenMap: Map<string, CatalogScreenEntry>;
	orderedScreenKeys: readonly string[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onNotify: (message: string) => void;
	onOpenComponent: (componentId: string) => void;
}) {
	const { prevKey, nextKey } = findNeighbors(
		orderedScreenKeys,
		activeScreen.scenario.key,
	);
	const liveFrame = resolveLiveFrameForScreen(activeScreen, route.theme);
	const sandbox = useSandboxConnection(
		activeScreen.scenario.key,
		route.theme,
		liveFrame?.isSandboxApp ?? false,
	);

	return (
		<>
			<StepNarrativeHeader
				entry={activeScreen}
				prevKey={prevKey}
				nextKey={nextKey}
				onStep={(key) => onUpdateRoute({ screenKey: key })}
			/>
			<VariantToolbar
				entry={activeScreen}
				route={route}
				standaloneHref={liveFrame?.src ?? null}
				controlCount={sandbox.controls.length}
				eventCount={sandbox.events.length}
				onUpdateRoute={onUpdateRoute}
				onReset={sandbox.resetSandbox}
				onNotify={onNotify}
			/>
			<div className="flex flex-1 min-h-0 overflow-hidden">
				<LiveStage
					frame={liveFrame}
					fallbackEntry={activeScreen}
					viewport={route.viewport}
					resetKey={sandbox.resetKey}
					iframeRef={sandbox.iframeRef}
					sandboxError={sandbox.sandboxError}
				/>
				{route.inspect && (
					<InspectDrawer
						controls={sandbox.controls}
						values={sandbox.values}
						events={sandbox.events}
						entry={activeScreen}
						onChangeControl={sandbox.setControlValue}
						onClearEvents={sandbox.clearEvents}
						onOpenComponent={onOpenComponent}
					/>
				)}
			</div>
			{activeFlow && (
				<FlowFilmstrip
					flow={activeFlow}
					screenMap={screenMap}
					activeKey={activeScreen.scenario.key}
					onSelectScreen={(screenKey) =>
						onUpdateRoute({ flowId: activeFlow.id, screenKey })
					}
				/>
			)}
		</>
	);
}

export function FlowWalkthroughView({
	flows,
	screenMap,
	activeScreen,
	orderedScreenKeys,
	route,
	onUpdateRoute,
	onNotify,
	onOpenComponent,
}: FlowWalkthroughViewProps) {
	const activeFlow = activeScreen
		? flows.find((flow) => flow.id === activeScreen.scenario.flowId)
		: flows[0];

	return (
		<div className="flex flex-1 min-h-0 overflow-hidden">
			<FlowSidebarList
				flows={flows}
				screenMap={screenMap}
				activeKey={activeScreen?.scenario.key ?? ""}
				onSelectScreen={(flowId, screenKey) =>
					onUpdateRoute(
						selectRouteForTarget(
							screenMap.get(screenKey),
							flowId,
							screenKey,
							route,
						),
					)
				}
			/>

			<main className="flex flex-1 min-w-0 flex-col p-2.5 pl-0">
				<div className="catalog-card-inset flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl">
					{activeScreen ? (
						<ActiveScreenPane
							activeScreen={activeScreen}
							activeFlow={activeFlow}
							screenMap={screenMap}
							orderedScreenKeys={orderedScreenKeys}
							route={route}
							onUpdateRoute={onUpdateRoute}
							onNotify={onNotify}
							onOpenComponent={onOpenComponent}
						/>
					) : (
						<div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-secondary)]">
							No screens match the current filter.
						</div>
					)}
				</div>
			</main>
		</div>
	);
}
