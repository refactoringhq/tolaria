import {
	ArrowLeft,
	ArrowRight,
	Code,
	Info,
	UserCircle,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	type CatalogScreenEntry,
	type FlowDefinition,
	variantId,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { CompareStage } from "./CompareStage.tsx";
import { FlowFilmstrip, FlowSidebarList } from "./FlowSidebar.tsx";
import { DiffStatusPill, SourcePill } from "./StatusPills.tsx";
import { VariantToolbar } from "./VariantToolbar.tsx";

interface FlowWalkthroughViewProps {
	flows: readonly FlowDefinition[];
	screenMap: Map<string, CatalogScreenEntry>;
	activeScreen: CatalogScreenEntry | undefined;
	orderedScreenKeys: readonly string[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onNotify: (message: string) => void;
	onApproveScreen: (key: string) => void;
	onOpenProposalModal: () => void;
}

function ScreenMetadataStrip({
	entry,
	route,
}: {
	entry: CatalogScreenEntry;
	route: CatalogRouteState;
}) {
	const variant = entry.current[variantId(route.viewport, route.theme)];
	const hints = entry.scenario.componentHints ?? [];
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-note-list)] px-4 py-2 text-[11px] text-[var(--text-secondary)]">
			<div className="flex flex-wrap items-center gap-3">
				<span className="catalog-mono text-[var(--text-primary)]">
					{entry.scenario.key}
				</span>
				{variant && (
					<span>
						{variant.width}×{variant.height} · commit{" "}
						<span className="catalog-mono">
							{variant.commitSha.slice(0, 8)}
						</span>
						{variant.cloudCommitSha && (
							<>
								{" "}
								· cloud{" "}
								<span className="catalog-mono">
									{variant.cloudCommitSha.slice(0, 8)}
								</span>
							</>
						)}
					</span>
				)}
			</div>
			{hints.length > 0 && (
				<div className="flex items-center gap-1.5">
					<Code size={12} />
					<span className="catalog-mono truncate max-w-md">
						{hints.join(" · ")}
					</span>
				</div>
			)}
		</div>
	);
}

function StepNavButtons({
	prevKey,
	nextKey,
	showMetadata,
	onStep,
	onToggleMetadata,
}: {
	prevKey: string | undefined;
	nextKey: string | undefined;
	showMetadata: boolean;
	onStep: (key: string) => void;
	onToggleMetadata: () => void;
}) {
	return (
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
			<Button
				type="button"
				variant={showMetadata ? "secondary" : "ghost"}
				size="icon-xs"
				aria-label="Toggle screen metadata"
				title="Screen provenance & components"
				onClick={onToggleMetadata}
			>
				<Info size={14} />
			</Button>
		</div>
	);
}

function StepNarrativeHeader({
	entry,
	prevKey,
	nextKey,
	showMetadata,
	onStep,
	onToggleMetadata,
}: {
	entry: CatalogScreenEntry;
	prevKey: string | undefined;
	nextKey: string | undefined;
	showMetadata: boolean;
	onStep: (key: string) => void;
	onToggleMetadata: () => void;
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
					<DiffStatusPill
						status={entry.changeStatus}
						diffRatio={entry.maxDiffRatio}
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
			<StepNavButtons
				prevKey={prevKey}
				nextKey={nextKey}
				showMetadata={showMetadata}
				onStep={onStep}
				onToggleMetadata={onToggleMetadata}
			/>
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

export function FlowWalkthroughView({
	flows,
	screenMap,
	activeScreen,
	orderedScreenKeys,
	route,
	onUpdateRoute,
	onNotify,
	onApproveScreen,
	onOpenProposalModal,
}: FlowWalkthroughViewProps) {
	const [showMetadata, setShowMetadata] = useState(false);
	const { prevKey, nextKey } = findNeighbors(
		orderedScreenKeys,
		activeScreen?.scenario.key,
	);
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
						<>
							<StepNarrativeHeader
								entry={activeScreen}
								prevKey={prevKey}
								nextKey={nextKey}
								showMetadata={showMetadata}
								onStep={(key) => onUpdateRoute({ screenKey: key })}
								onToggleMetadata={() => setShowMetadata((open) => !open)}
							/>
							<VariantToolbar
								entry={activeScreen}
								route={route}
								onUpdateRoute={onUpdateRoute}
								onNotify={onNotify}
								onApproveScreen={() =>
									onApproveScreen(activeScreen.scenario.key)
								}
								onOpenProposalModal={onOpenProposalModal}
							/>
							<CompareStage
								entry={activeScreen}
								route={route}
								onOpenProposalModal={onOpenProposalModal}
							/>
							{showMetadata && (
								<ScreenMetadataStrip entry={activeScreen} route={route} />
							)}
							{activeFlow && (
								<FlowFilmstrip
									flow={activeFlow}
									screenMap={screenMap}
									activeKey={activeScreen.scenario.key}
									route={route}
									onSelectScreen={(screenKey) =>
										onUpdateRoute({ flowId: activeFlow.id, screenKey })
									}
								/>
							)}
						</>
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
