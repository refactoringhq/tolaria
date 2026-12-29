import {
	ArrowCounterClockwise,
	ArrowSquareOut,
	Copy,
	Desktop,
	DeviceMobile,
	DeviceTablet,
	LinkSimple,
	Moon,
	SlidersHorizontal,
	Sun,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	type CatalogScreenEntry,
	type CatalogTheme,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../../scenarios/schema.ts";
import {
	buildAgentReference,
	buildPermanentUrl,
	type CatalogRouteState,
} from "../state/catalogRoute.ts";

interface VariantToolbarProps {
	entry: CatalogScreenEntry;
	route: CatalogRouteState;
	standaloneHref: string | null;
	controlCount: number;
	eventCount: number;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onReset: () => void;
	onNotify: (message: string) => void;
}

const VIEWPORT_ICONS: Record<CatalogViewport, ReactNode> = {
	desktop: <Desktop size={13} />,
	tablet: <DeviceTablet size={13} />,
	phone: <DeviceMobile size={13} />,
};

async function copyText(
	text: string,
	successMessage: string,
	onNotify: (msg: string) => void,
): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
		onNotify(successMessage);
	} catch {
		onNotify("Clipboard unavailable in this browser context.");
	}
}

function SegmentedButton({
	active,
	onClick,
	title,
	children,
}: {
	active: boolean;
	onClick: () => void;
	title?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			title={title}
			aria-pressed={active}
			onClick={onClick}
			className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
				active
					? "bg-[var(--surface-app)] text-[var(--text-primary)] shadow-xs border border-[var(--border-default)]"
					: "text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent"
			}`}
		>
			{children}
		</button>
	);
}

function ViewportGroup({
	viewports,
	active,
	onSelect,
}: {
	viewports: readonly CatalogViewport[];
	active: CatalogViewport;
	onSelect: (vp: CatalogViewport) => void;
}) {
	return (
		<fieldset
			aria-label="Viewport"
			className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
		>
			{viewports.map((vp) => (
				<SegmentedButton
					key={vp}
					active={active === vp}
					title={`${VIEWPORT_SPECS[vp].label} (${VIEWPORT_SPECS[vp].width}×${VIEWPORT_SPECS[vp].height})`}
					onClick={() => onSelect(vp)}
				>
					{VIEWPORT_ICONS[vp]}
					<span>{VIEWPORT_SPECS[vp].label}</span>
				</SegmentedButton>
			))}
		</fieldset>
	);
}

function ThemeGroup({
	themes,
	active,
	onSelect,
}: {
	themes: readonly CatalogTheme[];
	active: CatalogTheme;
	onSelect: (theme: CatalogTheme) => void;
}) {
	return (
		<fieldset
			aria-label="Screen theme"
			className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
		>
			{themes.map((theme) => (
				<SegmentedButton
					key={theme}
					active={active === theme}
					onClick={() => onSelect(theme)}
				>
					{theme === "light" ? <Sun size={12} /> : <Moon size={12} />}
					<span className="capitalize">{theme}</span>
				</SegmentedButton>
			))}
		</fieldset>
	);
}

export function VariantToolbar({
	entry,
	route,
	standaloneHref,
	controlCount,
	eventCount,
	onUpdateRoute,
	onReset,
	onNotify,
}: VariantToolbarProps) {
	const permalink = buildPermanentUrl(
		{
			...route,
			platform: entry.scenario.platform,
			flowId: entry.scenario.flowId,
			screenKey: entry.scenario.key,
		},
		window.location.href,
	);
	const agentRef = buildAgentReference(entry, route, window.location.href);
	const inspectBadge = controlCount + eventCount;

	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2">
			<div className="flex flex-wrap items-center gap-2">
				<ViewportGroup
					viewports={entry.scenario.viewports}
					active={route.viewport}
					onSelect={(viewport) => onUpdateRoute({ viewport })}
				/>
				<ThemeGroup
					themes={entry.scenario.themes}
					active={route.theme}
					onSelect={(theme) => onUpdateRoute({ theme })}
				/>
				<Button
					type="button"
					variant="outline"
					size="xs"
					title="Reset interactive fixture state"
					onClick={onReset}
				>
					<ArrowCounterClockwise size={12} />
					<span>Reset</span>
				</Button>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				<Button
					type="button"
					variant={route.inspect ? "secondary" : "outline"}
					size="xs"
					aria-pressed={route.inspect}
					data-testid="toggle-inspect-btn"
					onClick={() => onUpdateRoute({ inspect: !route.inspect })}
				>
					<SlidersHorizontal size={13} />
					<span>Inspect</span>
					{inspectBadge > 0 && (
						<span className="catalog-mono rounded bg-[var(--accent-blue-light)] px-1 text-[10px] text-[var(--accent-blue-text)]">
							{inspectBadge}
						</span>
					)}
				</Button>
				{standaloneHref && (
					<Button asChild variant="outline" size="xs">
						<a
							href={standaloneHref}
							target="_blank"
							rel="noreferrer"
							title="Open live frame in standalone tab for DevTools inspection"
						>
							<ArrowSquareOut size={13} />
							<span className="hidden lg:inline">Standalone</span>
						</a>
					</Button>
				)}
				<Button
					type="button"
					variant="outline"
					size="xs"
					onClick={() =>
						void copyText(permalink, "Permanent URL copied.", onNotify)
					}
				>
					<LinkSimple size={13} />
					<span>Copy link</span>
				</Button>
				<Button
					type="button"
					variant="outline"
					size="xs"
					onClick={() =>
						void copyText(
							agentRef,
							"Markdown reference copied for Linear / agents.",
							onNotify,
						)
					}
				>
					<Copy size={13} />
					<span>Agent ref</span>
				</Button>
			</div>
		</div>
	);
}
