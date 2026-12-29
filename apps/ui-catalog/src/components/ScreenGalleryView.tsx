import { ArrowUpRight, GitCommit } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	type CaptureSource,
	type CatalogScreenEntry,
	type FlowDefinition,
	SOURCE_LABELS,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { LiveMountPill, SourcePill } from "./StatusPills.tsx";

interface ScreenGalleryViewProps {
	flows: readonly FlowDefinition[];
	screens: readonly CatalogScreenEntry[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onOpenScreen: (entry: CatalogScreenEntry) => void;
}

function collectSources(
	screens: readonly CatalogScreenEntry[],
): CaptureSource[] {
	return [...new Set(screens.map((entry) => entry.scenario.source))];
}

function groupScreensByFlow(
	screens: readonly CatalogScreenEntry[],
	sourceFilter: CaptureSource | "all",
): Map<string, CatalogScreenEntry[]> {
	const grouped = new Map<string, CatalogScreenEntry[]>();
	for (const entry of screens) {
		if (sourceFilter !== "all" && entry.scenario.source !== sourceFilter) {
			continue;
		}
		const list = grouped.get(entry.scenario.flowId) ?? [];
		list.push(entry);
		grouped.set(entry.scenario.flowId, list);
	}
	return grouped;
}

function ScreenDirectoryCard({
	entry,
	onOpen,
}: {
	entry: CatalogScreenEntry;
	onOpen: () => void;
}) {
	const latest = entry.recentChanges[0];
	return (
		<button
			type="button"
			onClick={onOpen}
			className="group flex flex-col gap-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-4 text-left transition-all hover:border-[var(--accent-blue)] hover:shadow-xs cursor-pointer"
		>
			<div className="flex items-start justify-between gap-2">
				<div className="min-w-0">
					<div className="flex items-center gap-1.5">
						<span className="catalog-mono rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
							{entry.scenario.step}
						</span>
						<h3 className="truncate text-xs font-semibold text-[var(--text-heading)]">
							{entry.scenario.title}
						</h3>
					</div>
					<p className="catalog-mono mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
						{entry.scenario.key}
					</p>
				</div>
				<ArrowUpRight
					size={14}
					className="shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-blue-text)]"
				/>
			</div>

			<p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
				{entry.scenario.summary}
			</p>

			<div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
				<SourcePill source={entry.scenario.source} />
				<LiveMountPill
					availability={entry.availability}
					mountKind={entry.mountKind}
				/>
				{latest && (
					<span className="catalog-mono inline-flex items-center gap-1 rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
						<GitCommit size={10} />
						{latest.shortSha}
					</span>
				)}
			</div>
		</button>
	);
}

export function ScreenGalleryView({
	flows,
	screens,
	route,
	onUpdateRoute,
	onOpenScreen,
}: ScreenGalleryViewProps) {
	const sources = collectSources(screens);
	const byFlow = groupScreensByFlow(screens, route.sourceFilter);

	return (
		<main className="flex flex-1 min-h-0 flex-col p-2.5">
			<div className="catalog-card-inset flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl">
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
					<div className="flex flex-wrap items-center gap-1.5">
						<Button
							type="button"
							size="xs"
							variant={route.sourceFilter === "all" ? "default" : "outline"}
							onClick={() => onUpdateRoute({ sourceFilter: "all" })}
						>
							All sources ({screens.length})
						</Button>
						{sources.map((src) => (
							<Button
								key={src}
								type="button"
								size="xs"
								variant={route.sourceFilter === src ? "default" : "outline"}
								onClick={() => onUpdateRoute({ sourceFilter: src })}
							>
								{SOURCE_LABELS[src]}
							</Button>
						))}
					</div>
					<span className="text-[11px] text-[var(--text-secondary)]">
						Click any screen to open its live interactive view
					</span>
				</div>

				<div className="flex-1 overflow-y-auto p-5 catalog-scrollbar">
					{flows.map((flow) => {
						const group = byFlow.get(flow.id);
						if (!group || group.length === 0) return null;
						return (
							<section key={flow.id} className="mb-8 last:mb-0">
								<div className="mb-3 flex items-baseline justify-between gap-3">
									<div>
										<h2 className="text-sm font-semibold text-[var(--text-heading)]">
											{flow.title}
										</h2>
										<p className="text-xs text-[var(--text-secondary)]">
											{flow.description}
										</p>
									</div>
									<span className="catalog-mono text-[11px] text-[var(--text-muted)] shrink-0">
										{group.length} screens
									</span>
								</div>
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
									{group.map((entry) => (
										<ScreenDirectoryCard
											key={entry.scenario.key}
											entry={entry}
											onOpen={() => onOpenScreen(entry)}
										/>
									))}
								</div>
							</section>
						);
					})}
				</div>
			</div>
		</main>
	);
}
