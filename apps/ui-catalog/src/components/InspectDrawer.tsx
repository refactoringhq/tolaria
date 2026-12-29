import {
	Code,
	Cube,
	GitCommit,
	SlidersHorizontal,
	Terminal,
	Trash,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { CatalogScreenEntry } from "../../scenarios/schema.ts";
import { getComponentMeta } from "../sandbox/componentCatalog.ts";
import type {
	ControlDefinition,
	ControlMap,
	ControlValue,
	SandboxEvent,
} from "../sandbox/sandboxBridge.ts";

interface InspectDrawerProps {
	controls: readonly ControlDefinition[];
	values: ControlMap;
	events: readonly SandboxEvent[];
	entry?: CatalogScreenEntry;
	sourcePath?: string;
	onChangeControl: (id: string, value: ControlValue) => void;
	onClearEvents: () => void;
	onOpenComponent?: (componentId: string) => void;
}

function ControlField({
	def,
	value,
	onChange,
}: {
	def: ControlDefinition;
	value: ControlValue;
	onChange: (next: ControlValue) => void;
}) {
	const fieldId = `inspect-control-${def.id}`;
	if (def.type === "boolean") {
		return (
			<div className="flex items-center justify-between gap-2 text-xs">
				<label htmlFor={fieldId} className="text-[var(--text-primary)]">
					{def.label}
				</label>
				<Switch
					id={fieldId}
					checked={value === true}
					onCheckedChange={(checked) => onChange(checked)}
				/>
			</div>
		);
	}
	if (def.type === "select" && def.options) {
		return (
			<div className="flex flex-col gap-1 text-xs">
				<label htmlFor={fieldId} className="text-[var(--text-secondary)]">
					{def.label}
				</label>
				<select
					id={fieldId}
					value={String(value)}
					onChange={(e) => onChange(e.target.value)}
					className="h-8 rounded-md border border-[var(--border-default)] bg-[var(--surface-app)] px-2 text-xs text-[var(--text-primary)]"
				>
					{def.options.map((opt) => (
						<option key={opt.value} value={opt.value}>
							{opt.label}
						</option>
					))}
				</select>
			</div>
		);
	}
	if (def.type === "number") {
		return (
			<div className="flex flex-col gap-1 text-xs">
				<label htmlFor={fieldId} className="text-[var(--text-secondary)]">
					{def.label}
				</label>
				<Input
					id={fieldId}
					type="number"
					min={def.min}
					max={def.max}
					step={def.step ?? 1}
					value={Number(value)}
					onChange={(e) => onChange(Number(e.target.value))}
					className="h-8 text-xs"
				/>
			</div>
		);
	}
	return (
		<div className="flex flex-col gap-1 text-xs">
			<label htmlFor={fieldId} className="text-[var(--text-secondary)]">
				{def.label}
			</label>
			<Input
				id={fieldId}
				type="text"
				value={String(value)}
				onChange={(e) => onChange(e.target.value)}
				className="h-8 text-xs"
			/>
		</div>
	);
}

function LinkedComponentsSection({
	storyIds,
	onOpenComponent,
}: {
	storyIds: readonly string[];
	onOpenComponent?: (id: string) => void;
}) {
	if (storyIds.length === 0 || !onOpenComponent) return null;
	return (
		<section className="space-y-2 border-b border-[var(--border-subtle)] p-3.5">
			<h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
				<Cube size={12} />
				<span>Components workbench</span>
			</h3>
			<div className="flex flex-wrap gap-1.5">
				{storyIds.map((id) => {
					const meta = getComponentMeta(id);
					return (
						<button
							key={id}
							type="button"
							onClick={() => onOpenComponent(id)}
							className="rounded-md border border-[var(--border-default)] bg-[var(--surface-sidebar)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-blue)] cursor-pointer"
						>
							{meta?.title ?? id}
						</button>
					);
				})}
			</div>
		</section>
	);
}

function ProvenanceSection({
	entry,
	sourcePath,
}: {
	entry?: CatalogScreenEntry;
	sourcePath?: string;
}) {
	const hints = entry?.scenario.componentHints ?? (sourcePath ? [sourcePath] : []);
	const recent = entry?.recentChanges ?? [];
	if (hints.length === 0 && recent.length === 0) return null;

	return (
		<section className="space-y-2.5 p-3.5">
			{hints.length > 0 && (
				<div className="space-y-1">
					<h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
						<Code size={12} />
						<span>Source files</span>
					</h3>
					<ul className="space-y-1">
						{hints.map((hint) => (
							<li
								key={hint}
								className="catalog-mono truncate text-[11px] text-[var(--text-primary)]"
								title={hint}
							>
								{hint}
							</li>
						))}
					</ul>
				</div>
			)}

			{recent.length > 0 && (
				<div className="space-y-1.5 pt-1">
					<h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
						<GitCommit size={12} />
						<span>Recent commits</span>
					</h3>
					<ul className="space-y-1.5">
						{recent.slice(0, 3).map((change) => (
							<li
								key={change.commitSha}
								className="rounded-md bg-[var(--surface-sidebar)] p-2 text-[11px]"
							>
								<div className="flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
									<span className="catalog-mono">{change.shortSha}</span>
									<span>{change.date.slice(0, 10)}</span>
								</div>
								<p className="mt-0.5 line-clamp-2 text-[var(--text-primary)]">
									{change.subject}
								</p>
							</li>
						))}
					</ul>
				</div>
			)}
		</section>
	);
}

export function InspectDrawer({
	controls,
	values,
	events,
	entry,
	sourcePath,
	onChangeControl,
	onClearEvents,
	onOpenComponent,
}: InspectDrawerProps) {
	return (
		<aside
			aria-label="Interactive inspector"
			data-testid="inspect-drawer"
			className="flex w-76 shrink-0 flex-col overflow-y-auto border-l border-[var(--border-subtle)] bg-[var(--surface-app)] catalog-scrollbar"
		>
			<section className="space-y-3 border-b border-[var(--border-subtle)] p-3.5">
				<h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
					<SlidersHorizontal size={12} />
					<span>Live controls</span>
				</h3>
				{controls.length === 0 ? (
					<p className="text-xs text-[var(--text-muted)]">
						Interact directly inside the canvas. No extra fixture knobs for this
						view.
					</p>
				) : (
					<div className="space-y-3">
						{controls.map((def) => (
							<ControlField
								key={def.id}
								def={def}
								value={values[def.id] ?? def.defaultValue}
								onChange={(next) => onChangeControl(def.id, next)}
							/>
						))}
					</div>
				)}
			</section>

			<section className="space-y-2 border-b border-[var(--border-subtle)] p-3.5">
				<div className="flex items-center justify-between">
					<h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
						<Terminal size={12} />
						<span>Event log ({events.length})</span>
					</h3>
					{events.length > 0 && (
						<Button
							type="button"
							variant="ghost"
							size="xs"
							onClick={onClearEvents}
						>
							<Trash size={11} />
							<span>Clear</span>
						</Button>
					)}
				</div>
				{events.length === 0 ? (
					<p className="text-[11px] text-[var(--text-muted)]">
						Click buttons, submit forms, or trigger links in the live frame to
						inspect real callbacks.
					</p>
				) : (
					<ul className="max-h-48 space-y-1 overflow-y-auto catalog-scrollbar">
						{events.map((evt) => (
							<li
								key={evt.id}
								className="rounded bg-[var(--surface-sidebar)] px-2 py-1 text-[11px]"
							>
								<div className="flex items-center justify-between gap-2">
									<span className="catalog-mono font-medium text-[var(--accent-blue-text)]">
										{evt.name}
									</span>
									<span className="catalog-mono text-[10px] text-[var(--text-muted)]">
										{evt.time}
									</span>
								</div>
								<p className="truncate text-[var(--text-secondary)]">
									{evt.detail}
								</p>
							</li>
						))}
					</ul>
				)}
			</section>

			<LinkedComponentsSection
				storyIds={entry?.componentStoryIds ?? []}
				onOpenComponent={onOpenComponent}
			/>

			<ProvenanceSection entry={entry} sourcePath={sourcePath} />
		</aside>
	);
}
