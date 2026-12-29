import {
	ArrowCounterClockwise,
	ArrowSquareOut,
	Desktop,
	DeviceMobile,
	DeviceTablet,
	Moon,
	Sun,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	type CatalogScreenEntry,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../../scenarios/schema.ts";
import {
	COMPONENT_CATALOG,
	COMPONENT_CATEGORIES,
	type ComponentStoryMeta,
	getComponentMeta,
} from "../sandbox/componentCatalog.ts";
import type { CatalogRouteState } from "../state/catalogRoute.ts";
import { useSandboxConnection } from "../state/useSandboxConnection.ts";
import { InspectDrawer } from "./InspectDrawer.tsx";
import { LiveStage } from "./LiveStage.tsx";
import { resolveLiveFrameForComponent } from "./liveFrameResolver.ts";

interface ComponentWorkbenchViewProps {
	screens: readonly CatalogScreenEntry[];
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onOpenScreen: (entry: CatalogScreenEntry) => void;
}

function matchesComponentSearch(
	item: ComponentStoryMeta,
	query: string,
): boolean {
	if (!query) return true;
	const needle = query.toLowerCase();
	return (
		item.title.toLowerCase().includes(needle) ||
		item.id.toLowerCase().includes(needle) ||
		item.sourcePath.toLowerCase().includes(needle) ||
		item.category.toLowerCase().includes(needle)
	);
}

function ComponentSidebar({
	items,
	activeId,
	onSelect,
}: {
	items: readonly ComponentStoryMeta[];
	activeId: string;
	onSelect: (id: string) => void;
}) {
	return (
		<aside
			aria-label="Tolaria components"
			className="flex w-72 shrink-0 flex-col overflow-y-auto bg-[var(--surface-sidebar)] px-2.5 py-3 catalog-scrollbar"
		>
			{COMPONENT_CATEGORIES.map((category) => {
				const group = items.filter((item) => item.category === category);
				if (group.length === 0) return null;
				return (
					<section key={category} className="mb-4">
						<h2 className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
							{category}
						</h2>
						<ul className="space-y-0.5">
							{group.map((item) => {
								const active = item.id === activeId;
								return (
									<li key={item.id}>
										<button
											type="button"
											aria-current={active ? "page" : undefined}
											onClick={() => onSelect(item.id)}
											className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
												active
													? "bg-[var(--sidebar-item-highlight)] font-medium text-[var(--text-primary)] shadow-xs"
													: "text-[var(--text-secondary)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)]"
											}`}
										>
											<span className="truncate">{item.title}</span>
											<span className="catalog-mono text-[10px] text-[var(--text-muted)]">
												{item.scope}
											</span>
										</button>
									</li>
								);
							})}
						</ul>
					</section>
				);
			})}
		</aside>
	);
}

function UsedInScreensStrip({
	usedIn,
	onOpenScreen,
}: {
	usedIn: readonly CatalogScreenEntry[];
	onOpenScreen: (entry: CatalogScreenEntry) => void;
}) {
	if (usedIn.length === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2 text-[11px]">
			<span className="font-medium text-[var(--text-secondary)]">
				Used in flows:
			</span>
			{usedIn.map((entry) => (
				<button
					key={entry.scenario.key}
					type="button"
					onClick={() => onOpenScreen(entry)}
					className="rounded-md border border-[var(--border-default)] bg-[var(--surface-sidebar)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:border-[var(--accent-blue)] cursor-pointer"
				>
					<span className="catalog-mono mr-1 text-[10px] text-[var(--text-muted)]">
						{entry.scenario.step}
					</span>
					{entry.scenario.title}
				</button>
			))}
		</div>
	);
}

function WorkbenchHeaderBar({
	meta,
	route,
	standaloneHref,
	onUpdateRoute,
	onReset,
}: {
	meta: ComponentStoryMeta;
	route: CatalogRouteState;
	standaloneHref: string;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onReset: () => void;
}) {
	const viewports: readonly CatalogViewport[] = ["desktop", "tablet", "phone"];
	return (
		<div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
			<div className="min-w-0 space-y-1">
				<div className="flex flex-wrap items-center gap-2">
					<h1 className="text-base font-semibold text-[var(--text-heading)]">
						{meta.title}
					</h1>
					<span className="catalog-mono rounded bg-[var(--surface-sidebar)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
						{meta.sourcePath}
					</span>
				</div>
				<p className="text-xs text-[var(--text-secondary)]">{meta.summary}</p>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				{viewports.map((vp) => (
					<Button
						key={vp}
						type="button"
						size="xs"
						variant={route.viewport === vp ? "secondary" : "outline"}
						onClick={() => onUpdateRoute({ viewport: vp })}
					>
						{vp === "desktop" ? (
							<Desktop size={12} />
						) : vp === "tablet" ? (
							<DeviceTablet size={12} />
						) : (
							<DeviceMobile size={12} />
						)}
						<span>{VIEWPORT_SPECS[vp].label}</span>
					</Button>
				))}
				<Button
					type="button"
					size="xs"
					variant="outline"
					onClick={() =>
						onUpdateRoute({
							theme: route.theme === "light" ? "dark" : "light",
						})
					}
				>
					{route.theme === "light" ? <Sun size={12} /> : <Moon size={12} />}
					<span className="capitalize">{route.theme}</span>
				</Button>
				<Button type="button" size="xs" variant="outline" onClick={onReset}>
					<ArrowCounterClockwise size={12} />
					<span>Reset</span>
				</Button>
				<Button asChild size="xs" variant="outline">
					<a href={standaloneHref} target="_blank" rel="noreferrer">
						<ArrowSquareOut size={12} />
						<span>Standalone</span>
					</a>
				</Button>
			</div>
		</div>
	);
}

export function ComponentWorkbenchView({
	screens,
	route,
	onUpdateRoute,
	onOpenScreen,
}: ComponentWorkbenchViewProps) {
	const filtered = COMPONENT_CATALOG.filter((item) =>
		matchesComponentSearch(item, route.search.trim()),
	);
	const activeMeta =
		getComponentMeta(route.componentId) ?? filtered[0] ?? COMPONENT_CATALOG[0];
	const liveFrame = resolveLiveFrameForComponent(
		activeMeta.id,
		activeMeta.title,
		route.theme,
	);
	const sandbox = useSandboxConnection(activeMeta.id, route.theme, true);
	const usedIn = screens.filter((entry) =>
		entry.componentStoryIds.includes(activeMeta.id),
	);

	return (
		<div className="flex flex-1 min-h-0 overflow-hidden">
			<ComponentSidebar
				items={filtered}
				activeId={activeMeta.id}
				onSelect={(componentId) => onUpdateRoute({ componentId })}
			/>

			<main className="flex flex-1 min-w-0 flex-col p-2.5 pl-0">
				<div className="catalog-card-inset flex flex-1 min-h-0 flex-col overflow-hidden rounded-xl">
					<WorkbenchHeaderBar
						meta={activeMeta}
						route={route}
						standaloneHref={liveFrame.src}
						onUpdateRoute={onUpdateRoute}
						onReset={sandbox.resetSandbox}
					/>
					<div className="flex flex-1 min-h-0 overflow-hidden">
						<LiveStage
							frame={liveFrame}
							viewport={route.viewport}
							resetKey={sandbox.resetKey}
							iframeRef={sandbox.iframeRef}
							sandboxError={sandbox.sandboxError}
						/>
						<InspectDrawer
							controls={sandbox.controls}
							values={sandbox.values}
							events={sandbox.events}
							sourcePath={activeMeta.sourcePath}
							onChangeControl={sandbox.setControlValue}
							onClearEvents={sandbox.clearEvents}
						/>
					</div>
					<UsedInScreensStrip usedIn={usedIn} onOpenScreen={onOpenScreen} />
				</div>
			</main>
		</div>
	);
}
