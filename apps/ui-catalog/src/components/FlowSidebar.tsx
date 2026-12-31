import type {
	CatalogScreenEntry,
	FlowDefinition,
} from "../../scenarios/schema.ts";

function stepStatusDot(
	entry: CatalogScreenEntry,
): { color: string; title: string } {
	if (entry.availability === "live") {
		if (entry.recentChanges.length > 0) {
			return {
				color: "bg-[var(--accent-blue)]",
				title: "Live · changed in recent commits",
			};
		}
		return {
			color: "bg-[var(--accent-green)]",
			title: "Live interactive screen",
		};
	}
	if (entry.availability === "external" || entry.availability === "planned") {
		return {
			color: "bg-[var(--accent-yellow)]",
			title: "External third-party handoff",
		};
	}
	return {
		color: "bg-[var(--border-strong)]",
		title: "Pending asset sync",
	};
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
				<span
					title={dot.title}
					className={`size-1.5 shrink-0 rounded-full ${dot.color}`}
				/>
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

function FilmstripStepPill({
	entry,
	isActive,
	onClick,
}: {
	entry: CatalogScreenEntry;
	isActive: boolean;
	onClick: () => void;
}) {
	const dot = stepStatusDot(entry);
	const borderClass = isActive
		? "border-[var(--accent-blue)] bg-[var(--state-selected)] text-[var(--text-primary)]"
		: "border-[var(--border-default)] bg-[var(--surface-sidebar)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]";
	return (
		<button
			type="button"
			onClick={onClick}
			className={`flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${borderClass}`}
		>
			<span className={`size-1.5 shrink-0 rounded-full ${dot.color}`} />
			<span className="catalog-mono text-[10px] text-[var(--text-muted)]">
				{entry.scenario.step}
			</span>
			<span className="max-w-44 truncate font-medium">
				{entry.scenario.title}
			</span>
		</button>
	);
}

export function FlowFilmstrip({
	flow,
	screenMap,
	activeKey,
	onSelectScreen,
}: {
	flow: FlowDefinition;
	screenMap: Map<string, CatalogScreenEntry>;
	activeKey: string;
	onSelectScreen: (screenKey: string) => void;
}) {
	return (
		<div className="flex items-center gap-2 overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2 catalog-scrollbar">
			{flow.screenKeys.map((key) => {
				const entry = screenMap.get(key);
				if (!entry) return null;
				return (
					<FilmstripStepPill
						key={key}
						entry={entry}
						isActive={key === activeKey}
						onClick={() => onSelectScreen(key)}
					/>
				);
			})}
		</div>
	);
}
