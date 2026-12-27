import { Check, CheckCircle, GitDiff } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	type CatalogPlatform,
	type CatalogScreenEntry,
	PLATFORM_LABELS,
	variantId,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { CompareStage } from "./CompareStage.tsx";
import { DiffStatusPill, SourcePill } from "./StatusPills.tsx";
import { VariantToolbar } from "./VariantToolbar.tsx";

interface ChangesReviewViewProps {
	platform: CatalogPlatform;
	changedScreens: readonly CatalogScreenEntry[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onNotify: (message: string) => void;
	onApproveScreens: (
		keys: readonly string[],
		platform?: CatalogPlatform,
	) => Promise<void>;
	onOpenProposalModal: () => void;
}

type ChangeFilter = "all" | "changed" | "new";

function filterChangedScreens(
	screens: readonly CatalogScreenEntry[],
	filter: ChangeFilter,
): CatalogScreenEntry[] {
	return screens
		.filter((entry) => filter === "all" || entry.changeStatus === filter)
		.sort((a, b) => b.maxDiffRatio - a.maxDiffRatio);
}

function AllReviewedEmptyState({ platform }: { platform: CatalogPlatform }) {
	return (
		<main className="flex flex-1 items-center justify-center p-6">
			<div className="catalog-card-inset flex max-w-md flex-col items-center gap-3 rounded-xl p-10 text-center">
				<CheckCircle
					size={36}
					weight="duotone"
					className="text-[var(--accent-green)]"
				/>
				<h2 className="text-base font-semibold text-[var(--text-heading)]">
					All {PLATFORM_LABELS[platform]} screens are reviewed
				</h2>
				<p className="text-xs leading-relaxed text-[var(--text-secondary)]">
					Every captured screen matches its last approved baseline. Future
					visual changes from CI or local captures will queue here
					automatically.
				</p>
			</div>
		</main>
	);
}

function ChangesQueueSidebar({
	platform,
	totalChanged,
	visible,
	activeKey,
	filter,
	onFilterChange,
	onSelectScreen,
	onApproveAll,
}: {
	platform: CatalogPlatform;
	totalChanged: number;
	visible: readonly CatalogScreenEntry[];
	activeKey: string;
	filter: ChangeFilter;
	onFilterChange: (next: ChangeFilter) => void;
	onSelectScreen: (entry: CatalogScreenEntry) => void;
	onApproveAll: () => void;
}) {
	return (
		<aside className="flex w-80 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-sidebar)] p-3">
			<div className="mb-3 space-y-2">
				<h2 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-heading)]">
					<GitDiff size={14} />
					<span>
						{totalChanged} to review ({PLATFORM_LABELS[platform]})
					</span>
				</h2>
				<div className="flex items-center gap-1">
					{(["all", "changed", "new"] as const).map((kind) => (
						<Button
							key={kind}
							type="button"
							size="xs"
							variant={filter === kind ? "secondary" : "ghost"}
							onClick={() => onFilterChange(kind)}
						>
							<span className="capitalize">{kind}</span>
						</Button>
					))}
				</div>
				<Button
					type="button"
					variant="default"
					size="xs"
					className="w-full"
					onClick={onApproveAll}
				>
					<Check size={13} weight="bold" />
					<span>Approve all {totalChanged} screens</span>
				</Button>
			</div>

			<ul className="flex-1 space-y-1 overflow-y-auto catalog-scrollbar">
				{visible.map((entry) => {
					const isActive = entry.scenario.key === activeKey;
					return (
						<li key={entry.scenario.key}>
							<button
								type="button"
								onClick={() => onSelectScreen(entry)}
								className={`flex w-full flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
									isActive
										? "border-[var(--accent-blue)] bg-[var(--surface-app)] shadow-xs"
										: "border-transparent hover:bg-[var(--state-hover)]"
								}`}
							>
								<div className="flex items-center justify-between gap-2">
									<span className="truncate text-xs font-medium text-[var(--text-primary)]">
										{entry.scenario.title}
									</span>
									<DiffStatusPill
										status={entry.changeStatus}
										diffRatio={entry.maxDiffRatio}
									/>
								</div>
								<div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
									<span className="catalog-mono truncate">
										{entry.scenario.key}
									</span>
									<SourcePill source={entry.scenario.source} />
								</div>
							</button>
						</li>
					);
				})}
			</ul>
		</aside>
	);
}

export function ChangesReviewView({
	platform,
	changedScreens,
	route,
	onUpdateRoute,
	onNotify,
	onApproveScreens,
	onOpenProposalModal,
}: ChangesReviewViewProps) {
	const [filter, setFilter] = useState<ChangeFilter>("all");

	if (changedScreens.length === 0) {
		return <AllReviewedEmptyState platform={platform} />;
	}

	const visible = filterChangedScreens(changedScreens, filter);
	const active =
		visible.find((entry) => entry.scenario.key === route.screenKey) ??
		visible[0];

	const activeVKey = active ? variantId(route.viewport, route.theme) : "";
	const effectiveRoute: CatalogRouteState =
		route.compare === "single" && active?.previous[activeVKey]
			? { ...route, compare: "slider" }
			: route;

	return (
		<div className="flex flex-1 min-h-0 overflow-hidden">
			<ChangesQueueSidebar
				platform={platform}
				totalChanged={changedScreens.length}
				visible={visible}
				activeKey={active?.scenario.key ?? ""}
				filter={filter}
				onFilterChange={setFilter}
				onSelectScreen={(entry) =>
					onUpdateRoute({
						screenKey: entry.scenario.key,
						flowId: entry.scenario.flowId,
					})
				}
				onApproveAll={() =>
					void onApproveScreens(
						changedScreens.map((item) => item.scenario.key),
						platform,
					)
				}
			/>

			<main className="flex flex-1 min-w-0 flex-col p-2.5">
				<div className="catalog-card-inset flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl">
					{active && (
						<>
							<VariantToolbar
								entry={active}
								route={effectiveRoute}
								onUpdateRoute={onUpdateRoute}
								onNotify={onNotify}
								onApproveScreen={() =>
									void onApproveScreens([active.scenario.key], platform)
								}
								onOpenProposalModal={onOpenProposalModal}
							/>
							<CompareStage
								entry={active}
								route={effectiveRoute}
								onOpenProposalModal={onOpenProposalModal}
							/>
						</>
					)}
				</div>
			</main>
		</div>
	);
}
