import {
	ArrowsHorizontal,
	Clock,
	EnvelopeSimple,
	MagnifyingGlassMinus,
	MagnifyingGlassPlus,
	Plus,
	WarningCircle,
} from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	type CatalogScreenEntry,
	type CatalogTheme,
	type CatalogViewport,
	VIEWPORT_SPECS,
	variantId,
} from "../../scenarios/schema.ts";
import type { CatalogRouteState, CompareMode } from "../state/catalogRoute.ts";

interface CompareStageProps {
	entry: CatalogScreenEntry;
	route: CatalogRouteState;
	onOpenProposalModal: () => void;
}

interface ResolvedImages {
	primarySrc: string | null;
	primaryLabel: string;
	secondarySrc: string | null;
	secondaryLabel: string;
	diffSrc: string | null;
	diffPixels: number;
	diffRatio: number;
}

type ZoomLevel = "fit" | "100" | "135";

function prefixPath(path: string | undefined): string | null {
	return path ? `./${path}` : null;
}

function resolveDiffInfo(entry: CatalogScreenEntry, vKey: string) {
	const diff = entry.diffs[vKey];
	return {
		diffSrc: prefixPath(diff?.diffImagePath),
		diffPixels: diff?.diffPixels ?? 0,
		diffRatio: diff?.diffRatio ?? 0,
	};
}

function findMatchingProposal(
	entry: CatalogScreenEntry,
	route: CatalogRouteState,
) {
	return entry.proposals.find(
		(prop) => prop.viewport === route.viewport && prop.theme === route.theme,
	);
}

function resolveStageImages(
	entry: CatalogScreenEntry,
	route: CatalogRouteState,
): ResolvedImages {
	const vKey = variantId(route.viewport, route.theme);
	const currentSrc = prefixPath(entry.current[vKey]?.imagePath);
	const previousSrc = prefixPath(entry.previous[vKey]?.imagePath);
	const proposal = findMatchingProposal(entry, route);
	const diffInfo = resolveDiffInfo(entry, vKey);

	if (route.version === "proposed" && proposal) {
		return {
			primarySrc: prefixPath(proposal.imagePath),
			primaryLabel: `Proposed · ${proposal.title}`,
			secondarySrc: currentSrc,
			secondaryLabel: "Current build",
			diffSrc: null,
			diffPixels: 0,
			diffRatio: 0,
		};
	}
	if (route.version === "previous" && previousSrc) {
		return {
			primarySrc: previousSrc,
			primaryLabel: "Previous reviewed",
			secondarySrc: currentSrc,
			secondaryLabel: "Current build",
			...diffInfo,
		};
	}
	return {
		primarySrc: currentSrc,
		primaryLabel: "Current build",
		secondarySrc: previousSrc ?? prefixPath(proposal?.imagePath),
		secondaryLabel: previousSrc ? "Previous reviewed" : "Proposed",
		...diffInfo,
	};
}

function frameClassForViewport(viewport: CatalogViewport): string {
	if (viewport === "phone") return "catalog-frame-phone max-w-[393px]";
	if (viewport === "tablet") return "catalog-frame-tablet max-w-[820px]";
	return "catalog-frame-desktop max-w-[1280px]";
}

function EmailEnvelopeBar({ title }: { title: string }) {
	return (
		<div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--surface-sidebar)] px-3 py-1.5 text-[11px] text-[var(--text-secondary)]">
			<div className="flex items-center gap-1.5 min-w-0">
				<EnvelopeSimple size={13} className="shrink-0" />
				<span className="truncate font-medium text-[var(--text-primary)]">
					{title}
				</span>
			</div>
			<span className="catalog-mono text-[10px] text-[var(--text-muted)] shrink-0">
				noreply@mail.tolaria.md
			</span>
		</div>
	);
}

function EmptyCaptureCard({
	entry,
	viewport,
	theme,
	onOpenProposalModal,
}: {
	entry: CatalogScreenEntry;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	onOpenProposalModal: () => void;
}) {
	const isExternal = entry.scenario.source === "external";
	const heading = isExternal
		? "External third-party handoff"
		: entry.scenario.source === "planned"
			? "Planned / verification stop"
			: `No capture yet for ${VIEWPORT_SPECS[viewport].label} · ${theme}`;

	return (
		<div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-app)] p-8 text-center">
			<div className="flex size-11 items-center justify-center rounded-full bg-[var(--surface-sidebar)] text-[var(--text-secondary)]">
				{isExternal ? <WarningCircle size={22} /> : <Clock size={22} />}
			</div>
			<h3 className="text-sm font-semibold text-[var(--text-heading)]">
				{heading}
			</h3>
			<p className="text-xs leading-relaxed text-[var(--text-secondary)]">
				{entry.scenario.notes ?? entry.scenario.summary}
			</p>
			<div className="mt-1 flex items-center gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					onClick={onOpenProposalModal}
				>
					<Plus size={14} />
					<span>Attach proposed design</span>
				</Button>
			</div>
		</div>
	);
}

function SplitSliderCanvas({
	leftSrc,
	leftLabel,
	rightSrc,
	rightLabel,
	alt,
}: {
	leftSrc: string;
	leftLabel: string;
	rightSrc: string;
	rightLabel: string;
	alt: string;
}) {
	const [splitPct, setSplitPct] = useState(50);

	return (
		<div className="relative select-none overflow-hidden">
			<img src={rightSrc} alt={alt} className="block w-full h-auto" />
			<div
				className="pointer-events-none absolute inset-0 overflow-hidden"
				style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
			>
				<img src={leftSrc} alt={leftLabel} className="block w-full h-auto" />
			</div>
			<div
				className="pointer-events-none absolute inset-y-0 w-0.5 bg-[var(--accent-blue)]"
				style={{ left: `${splitPct}%` }}
			>
				<div className="catalog-slider-handle absolute top-1/2 -left-3.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-on-fill)]">
					<ArrowsHorizontal size={14} weight="bold" />
				</div>
			</div>
			<span className="pointer-events-none absolute left-3 top-3 rounded bg-[var(--surface-overlay)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-on-fill)]">
				{leftLabel}
			</span>
			<span className="pointer-events-none absolute right-3 top-3 rounded bg-[var(--surface-overlay)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-on-fill)]">
				{rightLabel}
			</span>
			<input
				type="range"
				min={0}
				max={100}
				value={splitPct}
				aria-label="Comparison split position"
				onChange={(event) => setSplitPct(Number(event.target.value))}
				className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
			/>
		</div>
	);
}

function OnionCanvas({
	baseSrc,
	baseLabel,
	topSrc,
	topLabel,
}: {
	baseSrc: string;
	baseLabel: string;
	topSrc: string;
	topLabel: string;
}) {
	const [opacity, setOpacity] = useState(50);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-center gap-3 px-3 py-1.5 text-xs text-[var(--text-secondary)]">
				<span>{baseLabel}</span>
				<input
					type="range"
					min={0}
					max={100}
					value={opacity}
					aria-label="Overlay opacity"
					onChange={(event) => setOpacity(Number(event.target.value))}
					className="w-44 accent-[var(--accent-blue)]"
				/>
				<span>
					{topLabel} ({opacity}%)
				</span>
			</div>
			<div className="relative overflow-hidden">
				<img src={baseSrc} alt={baseLabel} className="block w-full h-auto" />
				<img
					src={topSrc}
					alt={topLabel}
					style={{ opacity: opacity / 100 }}
					className="pointer-events-none absolute inset-0 block w-full h-auto"
				/>
			</div>
		</div>
	);
}

function SideBySideCanvas({
	leftSrc,
	leftLabel,
	rightSrc,
	rightLabel,
}: {
	leftSrc: string;
	leftLabel: string;
	rightSrc: string;
	rightLabel: string;
}) {
	return (
		<div className="grid grid-cols-1 gap-4 xl:grid-cols-2 w-full max-w-[1600px] mx-auto">
			<figure className="catalog-frame-desktop flex flex-col">
				<figcaption className="border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
					{leftLabel}
				</figcaption>
				<img src={leftSrc} alt={leftLabel} className="block w-full h-auto" />
			</figure>
			<figure className="catalog-frame-desktop flex flex-col">
				<figcaption className="border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
					{rightLabel}
				</figcaption>
				<img src={rightSrc} alt={rightLabel} className="block w-full h-auto" />
			</figure>
		</div>
	);
}

function StageZoomBar({
	images,
	compare,
	zoom,
	onZoom,
}: {
	images: ResolvedImages;
	compare: CompareMode;
	zoom: ZoomLevel;
	onZoom: (next: ZoomLevel) => void;
}) {
	return (
		<div className="mb-3 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
			<div className="flex items-center gap-2">
				<span className="font-medium text-[var(--text-primary)]">
					{images.primaryLabel}
				</span>
				{compare === "diff" && images.diffPixels > 0 && (
					<span className="catalog-mono rounded bg-[var(--accent-red-light)] px-1.5 py-0.5 text-[var(--accent-red-text)]">
						{images.diffPixels.toLocaleString()} px changed (
						{(images.diffRatio * 100).toFixed(2)}%)
					</span>
				)}
			</div>
			<div className="flex items-center gap-1 rounded-md bg-[var(--surface-app)] p-0.5 border border-[var(--border-default)]">
				<Button
					type="button"
					variant={zoom === "fit" ? "secondary" : "ghost"}
					size="xs"
					onClick={() => onZoom("fit")}
				>
					<MagnifyingGlassMinus size={12} />
					<span>Fit</span>
				</Button>
				<Button
					type="button"
					variant={zoom === "100" ? "secondary" : "ghost"}
					size="xs"
					onClick={() => onZoom("100")}
				>
					<span>100%</span>
				</Button>
				<Button
					type="button"
					variant={zoom === "135" ? "secondary" : "ghost"}
					size="xs"
					onClick={() => onZoom("135")}
				>
					<MagnifyingGlassPlus size={12} />
					<span>135%</span>
				</Button>
			</div>
		</div>
	);
}

function FramedVisual({
	images,
	compare,
	title,
}: {
	images: ResolvedImages;
	compare: CompareMode;
	title: string;
}) {
	const primary = images.primarySrc ?? "";
	if (compare === "slider" && images.secondarySrc) {
		return (
			<SplitSliderCanvas
				leftSrc={images.secondarySrc}
				leftLabel={images.secondaryLabel}
				rightSrc={primary}
				rightLabel={images.primaryLabel}
				alt={title}
			/>
		);
	}
	if (compare === "onion" && images.secondarySrc) {
		return (
			<OnionCanvas
				baseSrc={images.secondarySrc}
				baseLabel={images.secondaryLabel}
				topSrc={primary}
				topLabel={images.primaryLabel}
			/>
		);
	}
	if (compare === "diff" && images.diffSrc) {
		return (
			<img
				src={images.diffSrc}
				alt={`${title} visual diff`}
				className="block w-full h-auto"
			/>
		);
	}
	return <img src={primary} alt={title} className="block w-full h-auto" />;
}

export function CompareStage({
	entry,
	route,
	onOpenProposalModal,
}: CompareStageProps) {
	const [zoom, setZoom] = useState<ZoomLevel>("fit");
	const images = resolveStageImages(entry, route);

	if (!images.primarySrc) {
		return (
			<div className="catalog-canvas-grid flex flex-1 items-center justify-center overflow-auto p-8">
				<EmptyCaptureCard
					entry={entry}
					viewport={route.viewport}
					theme={route.theme}
					onOpenProposalModal={onOpenProposalModal}
				/>
			</div>
		);
	}

	const widthStyle =
		zoom === "fit" ? undefined : { width: `${zoom}%`, maxWidth: "none" };
	const showSideBySide =
		route.compare === "side-by-side" && Boolean(images.secondarySrc);

	return (
		<div className="catalog-canvas-grid relative flex-1 overflow-auto p-5 catalog-scrollbar">
			<StageZoomBar
				images={images}
				compare={route.compare}
				zoom={zoom}
				onZoom={setZoom}
			/>
			{showSideBySide && images.secondarySrc ? (
				<SideBySideCanvas
					leftSrc={images.secondarySrc}
					leftLabel={images.secondaryLabel}
					rightSrc={images.primarySrc}
					rightLabel={images.primaryLabel}
				/>
			) : (
				<div
					className={`mx-auto ${frameClassForViewport(route.viewport)}`}
					style={widthStyle}
				>
					{entry.scenario.source === "web-email" && (
						<EmailEnvelopeBar title={entry.scenario.title} />
					)}
					<FramedVisual
						images={images}
						compare={route.compare}
						title={entry.scenario.title}
					/>
				</div>
			)}
		</div>
	);
}
