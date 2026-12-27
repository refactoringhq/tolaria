import {
	type CatalogScreenEntry,
	type FlowDefinition,
	variantId,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";

function stepStatusDot(
	entry: CatalogScreenEntry,
): { color: string; title: string } | null {
	if (entry.changeStatus === "changed") {
		return {
			color: "bg-[var(--accent-red)]",
			title: "Visual diff awaiting review",
		};
	}
	if (entry.changeStatus === "new") {
		return {
			color: "bg-[var(--accent-blue)]",
			title: "New capture awaiting review",
		};
	}
	if (entry.changeStatus === "unchanged") {
		return {
			color: "bg-[var(--accent-green)]",
			title: "Reviewed and matching baseline",
		};
	}
	if (entry.availability === "planned" || entry.availability === "external") {
		return {
			color: "bg-[var(--border-strong)]",
			title: "Planned or external stop",
		};
	}
	return null;
}

function FlowStepRow({
	entry,
	isActive,
	onClick,
}: {
	entry: CatalogScreenEntry;
	isActive: boolean;
	onClick: () => void;
}) {
	const dot = stepStatusDot(entry);
	const rowStyle = isActive
		? "bg-[var(--sidebar-item-highlight)] font-medium text-[var(--text-primary)] shadow-xs"
		: "text-[var(--text-secondary)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)]";
	return (
		<li>
			<button
				type="button"
				aria-current={isActive ? "step" : undefined}
				onClick={onClick}
				className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${rowStyle}`}
			>
				<span className="flex items-center gap-1.5 min-w-0">
					<span className="catalog-mono text-[10px] text-[var(--text-muted)] shrink-0">
						{entry.scenario.step}
					</span>
					<span className="truncate">{entry.scenario.title}</span>
				</span>
				{dot && (
					<span
						title={dot.title}
						className={`size-1.5 shrink-0 rounded-full ${dot.color}`}
					/>
				)}
			</button>
		</li>
	);
}

export function FlowSidebarList({
	flows,
	screenMap,
	activeKey,
	onSelectScreen,
}: {
	flows: readonly FlowDefinition[];
	screenMap: Map<string, CatalogScreenEntry>;
	activeKey: string;
	onSelectScreen: (flowId: string, screenKey: string) => void;
}) {
	return (
		<aside
			aria-label="Flows and screens"
			className="flex w-72 shrink-0 flex-col overflow-y-auto bg-[var(--surface-sidebar)] px-2.5 py-3 catalog-scrollbar"
		>
			{flows.map((flow) => (
				<section key={flow.id} className="mb-4">
					<h2 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
						{flow.title}
					</h2>
					<ul className="space-y-0.5">
						{flow.screenKeys.map((key) => {
							const entry = screenMap.get(key);
							if (!entry) return null;
							return (
								<FlowStepRow
									key={key}
									entry={entry}
									isActive={key === activeKey}
									onClick={() => onSelectScreen(flow.id, key)}
								/>
							);
						})}
					</ul>
				</section>
			))}
		</aside>
	);
}

function FilmstripThumb({
	entry,
	isActive,
	route,
	onClick,
}: {
	entry: CatalogScreenEntry;
	isActive: boolean;
	route: CatalogRouteState;
	onClick: () => void;
}) {
	const variant =
		entry.current[variantId(route.viewport, route.theme)] ??
		Object.values(entry.current)[0];
	const borderClass = isActive
		? "border-[var(--accent-blue)] ring-2 ring-[var(--state-focus-halo)]"
		: "border-[var(--border-default)] hover:border-[var(--border-strong)]";
	return (
		<button
			type="button"
			onClick={onClick}
			className={`group flex w-32 shrink-0 flex-col overflow-hidden rounded-md border text-left transition-all cursor-pointer ${borderClass}`}
		>
			<div className="relative h-14 w-full overflow-hidden bg-[var(--surface-sidebar)]">
				{variant ? (
					<img
						src={`./${variant.imagePath}`}
						alt={entry.scenario.title}
						loading="lazy"
						className="h-full w-full object-cover object-top"
					/>
				) : (
					<div className="flex h-full items-center justify-center text-[10px] text-[var(--text-muted)]">
						{entry.scenario.source}
					</div>
				)}
			</div>
			<div className="truncate px-1.5 py-1 text-[10px] text-[var(--text-secondary)]">
				<span className="catalog-mono mr-1 text-[var(--text-muted)]">
					{entry.scenario.step}
				</span>
				{entry.scenario.title}
			</div>
		</button>
	);
}

export function FlowFilmstrip({
	flow,
	screenMap,
	activeKey,
	route,
	onSelectScreen,
}: {
	flow: FlowDefinition;
	screenMap: Map<string, CatalogScreenEntry>;
	activeKey: string;
	route: CatalogRouteState;
	onSelectScreen: (screenKey: string) => void;
}) {
	return (
		<div className="flex items-center gap-2 overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2 catalog-scrollbar">
			{flow.screenKeys.map((key) => {
				const entry = screenMap.get(key);
				if (!entry) return null;
				return (
					<FilmstripThumb
						key={key}
						entry={entry}
						isActive={key === activeKey}
						route={route}
						onClick={() => onSelectScreen(key)}
					/>
				);
			})}
		</div>
	);
}
