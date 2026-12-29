import {
	ArrowsHorizontal,
	Clock,
	EnvelopeSimple,
	WarningCircle,
} from "@phosphor-icons/react";
import {
	type PointerEvent as ReactPointerEvent,
	type RefObject,
	useState,
} from "react";
import {
	type CatalogScreenEntry,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../../scenarios/schema.ts";
import type { LiveFrameSpec } from "./liveFrameResolver.ts";

function frameClassForViewport(viewport: CatalogViewport): string {
	if (viewport === "phone") return "catalog-frame-phone";
	if (viewport === "tablet") return "catalog-frame-tablet";
	return "catalog-frame-desktop";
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

function UnavailableStageCard({ entry }: { entry: CatalogScreenEntry }) {
	const isExternal = entry.scenario.source === "external";
	const heading = isExternal
		? "External third-party handoff"
		: entry.mountKind === "cloud-html"
			? "Cloud HTML bundle not synced yet"
			: "Public website build not synced yet";
	const hint = isExternal
		? (entry.scenario.notes ?? entry.scenario.summary)
		: entry.mountKind === "cloud-html"
			? "Run node ../tolaria-cloud/tools/ui-catalog-capture/exportHtml.mjs and pnpm ui-catalog:merge to sync the real Cloud HTML and Email templates."
			: "Run PREVIEW_HOSTED_PAGES=1 pnpm docs:build && pnpm --filter @tolaria/landing build:tolaria-md && pnpm ui-catalog:merge.";

	return (
		<div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-app)] p-8 text-center">
			<div className="flex size-11 items-center justify-center rounded-full bg-[var(--surface-sidebar)] text-[var(--text-secondary)]">
				{isExternal ? <WarningCircle size={22} /> : <Clock size={22} />}
			</div>
			<h3 className="text-sm font-semibold text-[var(--text-heading)]">
				{heading}
			</h3>
			<p className="text-xs leading-relaxed text-[var(--text-secondary)]">
				{hint}
			</p>
		</div>
	);
}

function useResizableWidth(viewport: CatalogViewport) {
	const presetWidth = VIEWPORT_SPECS[viewport].width;
	const [override, setOverride] = useState<{
		viewport: CatalogViewport;
		width: number;
	} | null>(null);

	const customWidth = override?.viewport === viewport ? override.width : null;
	const activeWidth = customWidth ?? presetWidth;

	const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
		event.preventDefault();
		const startX = event.clientX;
		const initial = activeWidth;
		const onMove = (moveEvent: PointerEvent) => {
			const delta = (moveEvent.clientX - startX) * 2;
			const nextWidth = Math.max(
				320,
				Math.min(1680, Math.round(initial + delta)),
			);
			setOverride({ viewport, width: nextWidth });
		};
		const onUp = () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
	};

	const nudgeWidth = (delta: number) => {
		const nextWidth = Math.max(320, Math.min(1680, activeWidth + delta));
		setOverride({ viewport, width: nextWidth });
	};

	const onResizeKeyDown = (key: string) => {
		if (key === "ArrowLeft") nudgeWidth(-40);
		if (key === "ArrowRight") nudgeWidth(40);
	};

	return {
		activeWidth,
		isCustom: customWidth !== null,
		resetWidth: () => setOverride(null),
		startResize,
		onResizeKeyDown,
	};
}

export function LiveStage({
	frame,
	fallbackEntry,
	viewport,
	resetKey,
	iframeRef,
	sandboxError,
}: {
	frame: LiveFrameSpec | null;
	fallbackEntry?: CatalogScreenEntry;
	viewport: CatalogViewport;
	resetKey: number;
	iframeRef: RefObject<HTMLIFrameElement | null>;
	sandboxError: string | null;
}) {
	const resize = useResizableWidth(viewport);
	const height = viewport === "phone" ? 780 : viewport === "tablet" ? 860 : 760;

	if (!frame) {
		return (
			<div className="catalog-canvas-grid flex flex-1 items-center justify-center overflow-auto p-8">
				{fallbackEntry && <UnavailableStageCard entry={fallbackEntry} />}
			</div>
		);
	}

	return (
		<div className="catalog-canvas-grid relative flex flex-1 flex-col overflow-auto p-4 catalog-scrollbar">
			<div className="mb-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
				<div className="flex items-center gap-2">
					<span className="inline-flex size-2 rounded-full bg-[var(--accent-green)]" />
					<span className="font-medium text-[var(--text-primary)]">
						Interactive live render
					</span>
					<span className="catalog-mono text-[var(--text-muted)]">
						{resize.activeWidth}px × {height}px
					</span>
					{resize.isCustom && (
						<button
							type="button"
							onClick={resize.resetWidth}
							className="text-[var(--accent-blue-text)] underline cursor-pointer"
						>
							Reset width
						</button>
					)}
				</div>
				{sandboxError && (
					<span className="rounded bg-[var(--accent-red-light)] px-2 py-0.5 text-[var(--accent-red-text)]">
						Runtime error reported
					</span>
				)}
			</div>

			<div className="relative mx-auto flex items-stretch">
				<div
					className={`flex flex-col overflow-hidden ${frameClassForViewport(viewport)}`}
					style={{
						width: `${resize.activeWidth}px`,
						maxWidth: "calc(100vw - 360px)",
					}}
				>
					{frame.isEmail && <EmailEnvelopeBar title={frame.title} />}
					<iframe
						key={`${frame.src}::${resetKey}`}
						ref={iframeRef}
						src={frame.src}
						title={frame.title}
						sandbox={frame.sandbox}
						data-testid="live-stage-iframe"
						className="block w-full border-0 bg-[var(--surface-app)]"
						style={{ height: `${height}px` }}
					/>
				</div>
				<button
					type="button"
					aria-label="Resize interactive viewport width"
					title="Drag or use arrow keys to resize viewport width"
					onPointerDown={resize.startResize}
					onKeyDown={(e) => resize.onResizeKeyDown(e.key)}
					className="ml-1.5 flex w-3 cursor-ew-resize items-center justify-center rounded border-0 bg-transparent p-0 text-[var(--text-muted)] hover:bg-[var(--state-hover)] hover:text-[var(--text-primary)]"
				>
					<ArrowsHorizontal size={12} />
				</button>
			</div>
		</div>
	);
}
