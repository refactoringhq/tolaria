import { ArrowUpRight, CheckCircle, GitCommit } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	type CatalogPlatform,
	type CatalogScreenEntry,
	PLATFORM_LABELS,
} from "../../scenarios/schema.ts";
import { LiveMountPill, SourcePill } from "./StatusPills.tsx";

interface RecentChangesViewProps {
	platform: CatalogPlatform;
	changedScreens: readonly CatalogScreenEntry[];
	onOpenScreen: (entry: CatalogScreenEntry) => void;
}

function RecentScreenRow({
	entry,
	onOpen,
}: {
	entry: CatalogScreenEntry;
	onOpen: () => void;
}) {
	const latest = entry.recentChanges[0];
	return (
		<li className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-app)] p-4">
			<div className="min-w-0 flex-1 space-y-1.5">
				<div className="flex flex-wrap items-center gap-2">
					<span className="catalog-mono rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
						{entry.scenario.step}
					</span>
					<h2 className="text-sm font-semibold text-[var(--text-heading)]">
						{entry.scenario.title}
					</h2>
					<SourcePill source={entry.scenario.source} />
					<LiveMountPill
						availability={entry.availability}
						mountKind={entry.mountKind}
					/>
				</div>
				{latest && (
					<div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
						<span className="catalog-mono inline-flex items-center gap-1 rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]">
							<GitCommit size={12} />
							{latest.shortSha}
						</span>
						<span>{latest.date.slice(0, 10)}</span>
						<span className="font-medium text-[var(--text-primary)]">
							{latest.subject}
						</span>
					</div>
				)}
				{latest && latest.matchedFiles.length > 0 && (
					<p className="catalog-mono truncate text-[11px] text-[var(--text-muted)]">
						{latest.matchedFiles.join(" · ")}
					</p>
				)}
			</div>
			<Button type="button" size="xs" variant="default" onClick={onOpen}>
				<span>Inspect live</span>
				<ArrowUpRight size={13} />
			</Button>
		</li>
	);
}

export function RecentChangesView({
	platform,
	changedScreens,
	onOpenScreen,
}: RecentChangesViewProps) {
	const sorted = [...changedScreens].sort((a, b) =>
		(b.lastChangedAt ?? "").localeCompare(a.lastChangedAt ?? ""),
	);

	return (
		<main className="flex flex-1 min-h-0 flex-col p-2.5">
			<div className="catalog-card-inset flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl">
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3">
					<div>
						<h1 className="text-sm font-semibold text-[var(--text-heading)]">
							Recently changed · {PLATFORM_LABELS[platform]}
						</h1>
						<p className="text-xs text-[var(--text-secondary)]">
							Screens whose real Tolaria components were modified in recent Git
							commits.
						</p>
					</div>
					<span className="catalog-mono text-xs text-[var(--text-muted)]">
						{sorted.length} screen(s)
					</span>
				</div>

				{sorted.length === 0 ? (
					<div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
						<CheckCircle
							size={36}
							weight="duotone"
							className="text-[var(--accent-green)]"
						/>
						<h2 className="text-sm font-semibold text-[var(--text-heading)]">
							No recent component commits matched
						</h2>
						<p className="max-w-sm text-xs text-[var(--text-secondary)]">
							Browse Flows or Components to inspect any {PLATFORM_LABELS[platform]}{" "}
							screen live.
						</p>
					</div>
				) : (
					<ul className="flex-1 space-y-3 overflow-y-auto p-5 catalog-scrollbar">
						{sorted.map((entry) => (
							<RecentScreenRow
								key={entry.scenario.key}
								entry={entry}
								onOpen={() => onOpenScreen(entry)}
							/>
						))}
					</ul>
				)}
			</div>
		</main>
	);
}
