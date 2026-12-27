import {
	Check,
	Columns,
	Copy,
	Desktop,
	DeviceMobile,
	DeviceTablet,
	GitDiff,
	LinkSimple,
	Moon,
	Plus,
	SlidersHorizontal,
	Stack,
	Sun,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	type CatalogScreenEntry,
	type CatalogTheme,
	type CatalogViewport,
	type ScreenVersion,
	VIEWPORT_SPECS,
	variantId,
} from "../../scenarios/schema.ts";
import {
	buildAgentReference,
	buildPermanentUrl,
	type CatalogRouteState,
	type CompareMode,
} from "../state/catalogRoute.ts";

interface VariantToolbarProps {
	entry: CatalogScreenEntry;
	route: CatalogRouteState;
	onUpdateRoute: (patch: Partial<CatalogRouteState>) => void;
	onNotify: (message: string) => void;
	onApproveScreen: () => void;
	onOpenProposalModal: () => void;
}

const VIEWPORT_ICONS: Record<CatalogViewport, ReactNode> = {
	desktop: <Desktop size={13} />,
	tablet: <DeviceTablet size={13} />,
	phone: <DeviceMobile size={13} />,
};

const COMPARE_MODES: readonly {
	id: CompareMode;
	label: string;
	icon: ReactNode;
}[] = [
	{ id: "single", label: "Single", icon: <Desktop size={12} /> },
	{ id: "slider", label: "Split", icon: <SlidersHorizontal size={12} /> },
	{ id: "side-by-side", label: "Side by side", icon: <Columns size={12} /> },
	{ id: "diff", label: "Diff map", icon: <GitDiff size={12} /> },
	{ id: "onion", label: "Onion", icon: <Stack size={12} /> },
];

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
	disabled,
	onClick,
	title,
	children,
}: {
	active: boolean;
	disabled?: boolean;
	onClick: () => void;
	title?: string;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			disabled={disabled}
			title={title}
			aria-pressed={active}
			onClick={onClick}
			className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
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
	entry,
	route,
	onUpdateRoute,
}: Pick<VariantToolbarProps, "entry" | "route" | "onUpdateRoute">) {
	return (
		<fieldset
			aria-label="Viewport"
			className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
		>
			{entry.scenario.viewports.map((vp) => {
				const hasCapture = Boolean(entry.current[variantId(vp, route.theme)]);
				return (
					<SegmentedButton
						key={vp}
						active={route.viewport === vp}
						title={`${VIEWPORT_SPECS[vp].label} (${VIEWPORT_SPECS[vp].width}×${VIEWPORT_SPECS[vp].height})`}
						onClick={() => onUpdateRoute({ viewport: vp })}
					>
						{VIEWPORT_ICONS[vp]}
						<span>{VIEWPORT_SPECS[vp].label}</span>
						{hasCapture && (
							<span className="size-1.5 rounded-full bg-[var(--accent-green)]" />
						)}
					</SegmentedButton>
				);
			})}
		</fieldset>
	);
}

function ThemeGroup({
	entry,
	route,
	onUpdateRoute,
}: Pick<VariantToolbarProps, "entry" | "route" | "onUpdateRoute">) {
	const themes: readonly CatalogTheme[] = entry.scenario.themes;
	return (
		<fieldset
			aria-label="Screen theme"
			className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
		>
			{themes.map((theme) => (
				<SegmentedButton
					key={theme}
					active={route.theme === theme}
					onClick={() => onUpdateRoute({ theme })}
				>
					{theme === "light" ? <Sun size={12} /> : <Moon size={12} />}
					<span className="capitalize">{theme}</span>
				</SegmentedButton>
			))}
		</fieldset>
	);
}

function VersionGroup({
	entry,
	route,
	onUpdateRoute,
}: Pick<VariantToolbarProps, "entry" | "route" | "onUpdateRoute">) {
	const vKey = variantId(route.viewport, route.theme);
	const hasPrevious = Boolean(entry.previous[vKey]);
	const matchingProposals = entry.proposals.filter(
		(prop) => prop.viewport === route.viewport && prop.theme === route.theme,
	);
	const versions: { id: ScreenVersion; label: string; enabled: boolean }[] = [
		{ id: "current", label: "Current", enabled: true },
		{
			id: "proposed",
			label:
				matchingProposals.length > 0
					? `Proposed (${matchingProposals.length})`
					: "Proposed",
			enabled: matchingProposals.length > 0,
		},
		{ id: "previous", label: "Previous", enabled: hasPrevious },
	];

	return (
		<fieldset
			aria-label="Screen version"
			className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
		>
			{versions.map((ver) => (
				<SegmentedButton
					key={ver.id}
					active={route.version === ver.id}
					disabled={!ver.enabled}
					onClick={() => onUpdateRoute({ version: ver.id })}
				>
					<span>{ver.label}</span>
				</SegmentedButton>
			))}
		</fieldset>
	);
}

export function VariantToolbar({
	entry,
	route,
	onUpdateRoute,
	onNotify,
	onApproveScreen,
	onOpenProposalModal,
}: VariantToolbarProps) {
	const vKey = variantId(route.viewport, route.theme);
	const hasBaseline = Boolean(entry.previous[vKey]);
	const hasProposal = entry.proposals.some(
		(prop) => prop.viewport === route.viewport && prop.theme === route.theme,
	);
	const canCompare = hasBaseline || hasProposal;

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

	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-app)] px-4 py-2">
			<div className="flex flex-wrap items-center gap-2">
				<ViewportGroup
					entry={entry}
					route={route}
					onUpdateRoute={onUpdateRoute}
				/>
				<ThemeGroup entry={entry} route={route} onUpdateRoute={onUpdateRoute} />
				<VersionGroup
					entry={entry}
					route={route}
					onUpdateRoute={onUpdateRoute}
				/>

				{canCompare && (
					<fieldset
						aria-label="Compare mode"
						className="m-0 flex items-center gap-0.5 rounded-md border-0 bg-[var(--surface-sidebar)] p-0.5"
					>
						{COMPARE_MODES.map((mode) => (
							<SegmentedButton
								key={mode.id}
								active={route.compare === mode.id}
								disabled={
									mode.id === "diff" && !entry.diffs[vKey]?.diffImagePath
								}
								onClick={() => onUpdateRoute({ compare: mode.id })}
							>
								{mode.icon}
								<span className="hidden lg:inline">{mode.label}</span>
							</SegmentedButton>
						))}
					</fieldset>
				)}
			</div>

			<div className="flex items-center gap-1.5">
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
				<Button
					type="button"
					variant="outline"
					size="xs"
					onClick={onOpenProposalModal}
				>
					<Plus size={13} />
					<span>Proposal</span>
				</Button>
				{entry.hasChanges && (
					<Button
						type="button"
						variant="default"
						size="xs"
						onClick={onApproveScreen}
					>
						<Check size={13} weight="bold" />
						<span>Mark reviewed</span>
					</Button>
				)}
			</div>
		</div>
	);
}
