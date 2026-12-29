import {
	ClockCounterClockwise,
	Cube,
	Desktop,
	Globe,
	Keyboard,
	ListBullets,
	MagnifyingGlass,
	Moon,
	SquaresFour,
	Sun,
} from "@phosphor-icons/react";
import type { ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
	CatalogManifest,
	CatalogPlatform,
	CatalogTheme,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState, CatalogView } from "../state/catalogRoute.ts";
import { TolariaMark } from "./StatusPills.tsx";

interface CatalogHeaderProps {
	manifest: CatalogManifest;
	route: CatalogRouteState;
	chromeTheme: CatalogTheme;
	desktopRecentCount: number;
	webRecentCount: number;
	searchInputRef: RefObject<HTMLInputElement | null>;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onToggleChromeTheme: () => void;
	onOpenShortcuts: () => void;
}

function PlatformTab({
	platform,
	active,
	label,
	live,
	total,
	onSelect,
}: {
	platform: CatalogPlatform;
	active: boolean;
	label: string;
	live: number;
	total: number;
	onSelect: () => void;
}) {
	return (
		<button
			type="button"
			data-testid={`platform-tab-${platform}`}
			aria-pressed={active}
			onClick={onSelect}
			className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
				active
					? "bg-[var(--surface-app)] text-[var(--text-primary)] shadow-xs border border-[var(--border-default)]"
					: "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--state-hover)] border border-transparent"
			}`}
		>
			{platform === "desktop" ? (
				<Desktop size={14} weight={active ? "fill" : "regular"} />
			) : (
				<Globe size={14} weight={active ? "fill" : "regular"} />
			)}
			<span>{label}</span>
			<span className="catalog-mono text-[11px] text-[var(--text-muted)]">
				{live}/{total}
			</span>
		</button>
	);
}

function iconForView(view: CatalogView, active: boolean): ReactNode {
	if (view === "flows") {
		return <ListBullets size={14} weight={active ? "bold" : "regular"} />;
	}
	if (view === "screens") {
		return <SquaresFour size={14} weight={active ? "fill" : "regular"} />;
	}
	if (view === "components") {
		return <Cube size={14} weight={active ? "fill" : "regular"} />;
	}
	return <ClockCounterClockwise size={14} weight={active ? "bold" : "regular"} />;
}

function ViewTab({
	view,
	active,
	label,
	badge,
	onSelect,
}: {
	view: CatalogView;
	active: boolean;
	label: string;
	badge?: number;
	onSelect: () => void;
}) {
	return (
		<button
			type="button"
			data-testid={`view-tab-${view}`}
			aria-pressed={active}
			onClick={onSelect}
			className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
				active
					? "bg-[var(--state-selected)] text-[var(--accent-blue-text)]"
					: "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--state-hover)]"
			}`}
		>
			{iconForView(view, active)}
			<span>{label}</span>
			{badge !== undefined && badge > 0 && (
				<span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-blue)] px-1 text-[10px] font-semibold text-[var(--text-on-fill)]">
					{badge}
				</span>
			)}
		</button>
	);
}

export function CatalogHeader({
	manifest,
	route,
	chromeTheme,
	desktopRecentCount,
	webRecentCount,
	searchInputRef,
	onUpdateRoute,
	onToggleChromeTheme,
	onOpenShortcuts,
}: CatalogHeaderProps) {
	const activeRecent =
		route.platform === "desktop" ? desktopRecentCount : webRecentCount;
	const { desktop, web } = manifest.summary;

	return (
		<header className="flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--surface-sidebar)] px-4">
			<div className="flex items-center gap-3 min-w-0">
				<div className="flex items-center gap-2 shrink-0">
					<TolariaMark size={20} />
					<span className="text-sm font-semibold tracking-tight text-[var(--text-heading)]">
						Tolaria UI Catalog
					</span>
					<span
						title={`Tolaria ${manifest.build.tolariaSha}${manifest.build.cloudSha ? ` · Cloud ${manifest.build.cloudSha}` : ""}`}
						className="catalog-mono hidden xl:inline-flex items-center rounded bg-[var(--state-hover)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
					>
						{manifest.build.tolariaSha.slice(0, 8)}
					</span>
				</div>

				<fieldset
					aria-label="Platform selector"
					className="flex items-center gap-1 rounded-lg border-0 bg-[var(--border-subtle)] p-0.5 m-0"
				>
					<PlatformTab
						platform="desktop"
						active={route.platform === "desktop"}
						label="Desktop"
						live={desktop.liveScreens}
						total={desktop.totalScreens}
						onSelect={() => onUpdateRoute({ platform: "desktop" })}
					/>
					<PlatformTab
						platform="web"
						active={route.platform === "web"}
						label="Web"
						live={web.liveScreens}
						total={web.totalScreens}
						onSelect={() => onUpdateRoute({ platform: "web" })}
					/>
				</fieldset>
			</div>

			<nav aria-label="Catalog views" className="flex items-center gap-1">
				<ViewTab
					view="flows"
					active={route.view === "flows"}
					label="Flows"
					onSelect={() => onUpdateRoute({ view: "flows" })}
				/>
				<ViewTab
					view="screens"
					active={route.view === "screens"}
					label="Screens"
					onSelect={() => onUpdateRoute({ view: "screens" })}
				/>
				<ViewTab
					view="components"
					active={route.view === "components"}
					label="Components"
					onSelect={() => onUpdateRoute({ view: "components" })}
				/>
				<ViewTab
					view="changes"
					active={route.view === "changes"}
					label="Recent"
					badge={activeRecent}
					onSelect={() => onUpdateRoute({ view: "changes" })}
				/>
			</nav>

			<div className="flex items-center gap-2">
				<div className="relative hidden md:block w-48 lg:w-60">
					<MagnifyingGlass
						size={13}
						className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
					/>
					<Input
						ref={searchInputRef}
						type="search"
						value={route.search}
						onChange={(event) => onUpdateRoute({ search: event.target.value })}
						placeholder="Filter… (/)"
						aria-label="Filter catalog"
						className="h-8 pl-8 pr-2 text-xs bg-[var(--surface-app)]"
					/>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label="Toggle catalog light or dark appearance"
					title="Toggle catalog appearance"
					onClick={onToggleChromeTheme}
				>
					{chromeTheme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label="Keyboard shortcuts"
					title="Keyboard shortcuts (?)"
					onClick={onOpenShortcuts}
				>
					<Keyboard size={16} />
				</Button>
			</div>
		</header>
	);
}
