import { Moon, Sun } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	type CaptureSource,
	type CatalogScreenEntry,
	type FlowDefinition,
	SOURCE_LABELS,
	variantId,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { DiffStatusPill, SourcePill } from "./StatusPills.tsx";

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

function emptyLabelForAvailability(
	availability: CatalogScreenEntry["availability"],
): string {
	if (availability === "planned") return "Reference stop";
	if (availability === "external") return "External handoff";
	return "Not yet captured";
}

function ScreenThumbnailCard({
	entry,
	route,
	onOpen,
}: {
	entry: CatalogScreenEntry;
	route: CatalogRouteState;
	onOpen: () => void;
}) {
	const preferred =
		entry.current[variantId(route.viewport, route.theme)] ??
		entry.current[variantId("desktop", route.theme)] ??
		Object.values(entry.current)[0];

	return (
		<button
			type="button"
			onClick={onOpen}
			className="group flex flex-col overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] text-left transition-all hover:border-[var(--accent-blue)] hover:shadow-sm cursor-pointer"
		>
			<div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)]">
				{preferred ? (
					<img
						src={`./${preferred.imagePath}`}
						alt={entry.scenario.title}
						loading="lazy"
						className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
					/>
				) : (
					<div className="flex h-full flex-col items-center justify-center gap-1 p-4 text-center">
						<SourcePill source={entry.scenario.source} />
						<span className="text-[11px] text-[var(--text-muted)]">
							{emptyLabelForAvailability(entry.availability)}
						</span>
					</div>
				)}
				{entry.proposals.length > 0 && (
					<span className="absolute right-2 top-2 rounded-full bg-[var(--accent-purple)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-on-fill)]">
						Proposal
					</span>
				)}
			</div>

			<div className="flex flex-1 flex-col gap-1.5 p-3">
				<div className="min-w-0">
					<div className="flex items-center gap-1.5">
						<span className="catalog-mono text-[10px] text-[var(--text-muted)]">
							{entry.scenario.step}
						</span>
						<h3 className="truncate text-xs font-semibold text-[var(--text-heading)]">
							{entry.scenario.title}
						</h3>
					</div>
					<p className="catalog-mono truncate text-[10px] text-[var(--text-muted)]">
						{entry.scenario.key}
					</p>
				</div>
				<p className="line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
					{entry.scenario.summary}
				</p>
				<div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
					<SourcePill source={entry.scenario.source} />
					<DiffStatusPill
						status={entry.changeStatus}
						diffRatio={entry.maxDiffRatio}
					/>
				</div>
			</div>
		</button>
	);
}

function GalleryFilterBar({
	totalCount,
	sources,
	route,
	onUpdateRoute,
}: {
	totalCount: number;
	sources: readonly CaptureSource[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
}) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
			<div className="flex flex-wrap items-center gap-1.5">
				<Button
					type="button"
					size="xs"
					variant={route.sourceFilter === "all" ? "default" : "outline"}
					onClick={() => onUpdateRoute({ sourceFilter: "all" })}
				>
					All sources ({totalCount})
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
			<Button
				type="button"
				size="xs"
				variant="outline"
				onClick={() =>
					onUpdateRoute({ theme: route.theme === "light" ? "dark" : "light" })
				}
			>
				{route.theme === "light" ? <Sun size={12} /> : <Moon size={12} />}
				<span>Preview: {route.theme}</span>
			</Button>
		</div>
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
				<GalleryFilterBar
					totalCount={screens.length}
					sources={sources}
					route={route}
					onUpdateRoute={onUpdateRoute}
				/>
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
								<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
									{group.map((entry) => (
										<ScreenThumbnailCard
											key={entry.scenario.key}
											entry={entry}
											route={route}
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
