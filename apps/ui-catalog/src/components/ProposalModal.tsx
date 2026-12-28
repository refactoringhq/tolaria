import { UploadSimple } from "@phosphor-icons/react";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
	CatalogScreenEntry,
	CatalogTheme,
	CatalogViewport,
} from "../../scenarios/schema.ts";
import type { ProposalSubmission } from "../state/useCatalogState.ts";
import {
	CatalogDialog as Dialog,
	CatalogDialogContent as DialogContent,
	CatalogDialogDescription as DialogDescription,
	CatalogDialogFooter as DialogFooter,
	CatalogDialogHeader as DialogHeader,
	CatalogDialogTitle as DialogTitle,
} from "./CatalogDialog.tsx";

interface ProposalModalProps {
	open: boolean;
	entry: CatalogScreenEntry | undefined;
	viewport: CatalogViewport;
	theme: CatalogTheme;
	writable: boolean;
	onOpenChange: (open: boolean) => void;
	onSubmit: (submission: ProposalSubmission) => Promise<void>;
}

interface ProposalDraft {
	title: string;
	author: string;
	linearIssue: string;
	rationale: string;
	imageBase64: string;
	fileName: string;
}

const EMPTY_DRAFT: ProposalDraft = {
	title: "",
	author: "Luca",
	linearIssue: "",
	rationale: "",
	imageBase64: "",
	fileName: "",
};

function readFileAsDataUrl(file: File): Promise<string> {
	return new Promise((resolveFile, rejectFile) => {
		const reader = new FileReader();
		reader.onload = () => resolveFile(String(reader.result ?? ""));
		reader.onerror = () => rejectFile(new Error("Could not read PNG file"));
		reader.readAsDataURL(file);
	});
}

function StaticProposalHint({
	screenKey,
	viewport,
	theme,
}: {
	screenKey: string;
	viewport: CatalogViewport;
	theme: CatalogTheme;
}) {
	const snippet = `node --experimental-strip-types apps/ui-catalog/engine/cli.ts propose --screen ${screenKey} --viewport ${viewport} --theme ${theme} --image ./proposal.png --title "Redesign"`;
	return (
		<div className="space-y-3 text-xs text-[var(--text-secondary)]">
			<p>
				This catalog is running in static read-only mode. Register a proposal
				from the repository CLI:
			</p>
			<pre className="catalog-mono overflow-x-auto rounded-md border border-[var(--border-default)] bg-[var(--surface-sidebar)] p-3 text-[11px] text-[var(--text-primary)]">
				{snippet}
			</pre>
		</div>
	);
}

function ProposalUploadForm({
	draft,
	submitting,
	onPatch,
	onFileChange,
	onCancel,
	onSubmit,
}: {
	draft: ProposalDraft;
	submitting: boolean;
	onPatch: (patch: Partial<ProposalDraft>) => void;
	onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
	onCancel: () => void;
	onSubmit: (event: FormEvent) => void;
}) {
	return (
		<form onSubmit={onSubmit} className="space-y-3">
			<div className="space-y-1">
				<label
					htmlFor="proposal-title"
					className="text-xs font-medium text-[var(--text-primary)]"
				>
					Proposal title
				</label>
				<Input
					id="proposal-title"
					value={draft.title}
					onChange={(ev) => onPatch({ title: ev.target.value })}
					placeholder="e.g. Simplified invite seat confirmation"
					required
				/>
			</div>
			<div className="grid grid-cols-2 gap-3">
				<div className="space-y-1">
					<label
						htmlFor="proposal-author"
						className="text-xs font-medium text-[var(--text-primary)]"
					>
						Author / Agent
					</label>
					<Input
						id="proposal-author"
						value={draft.author}
						onChange={(ev) => onPatch({ author: ev.target.value })}
						placeholder="Luca / Claude / Pencil"
					/>
				</div>
				<div className="space-y-1">
					<label
						htmlFor="proposal-linear"
						className="text-xs font-medium text-[var(--text-primary)]"
					>
						Linear issue (optional)
					</label>
					<Input
						id="proposal-linear"
						value={draft.linearIssue}
						onChange={(ev) => onPatch({ linearIssue: ev.target.value })}
						placeholder="TOL-700"
					/>
				</div>
			</div>
			<div className="space-y-1">
				<label
					htmlFor="proposal-rationale"
					className="text-xs font-medium text-[var(--text-primary)]"
				>
					Rationale
				</label>
				<Input
					id="proposal-rationale"
					value={draft.rationale}
					onChange={(ev) => onPatch({ rationale: ev.target.value })}
					placeholder="What changed and why"
				/>
			</div>
			<label
				htmlFor="proposal-file"
				className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-sidebar)] px-4 py-5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-blue)]"
			>
				<UploadSimple size={16} />
				<span>{draft.fileName || "Choose a PNG screenshot or mockup…"}</span>
				<input
					id="proposal-file"
					type="file"
					accept="image/png"
					onChange={onFileChange}
					className="sr-only"
				/>
			</label>
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" disabled={!draft.imageBase64 || submitting}>
					{submitting ? "Saving…" : "Attach & Compare"}
				</Button>
			</DialogFooter>
		</form>
	);
}

export function ProposalModal({
	open,
	entry,
	viewport,
	theme,
	writable,
	onOpenChange,
	onSubmit,
}: ProposalModalProps) {
	const [draft, setDraft] = useState<ProposalDraft>(EMPTY_DRAFT);
	const [submitting, setSubmitting] = useState(false);

	if (!entry) return null;

	const patchDraft = (patch: Partial<ProposalDraft>) =>
		setDraft((prev) => ({ ...prev, ...patch }));

	const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;
		patchDraft({
			fileName: file.name,
			imageBase64: await readFileAsDataUrl(file),
		});
	};

	const handleSubmit = async (event: FormEvent) => {
		event.preventDefault();
		if (!draft.imageBase64) return;
		setSubmitting(true);
		try {
			await onSubmit({
				screenKey: entry.scenario.key,
				viewport,
				theme,
				title: draft.title.trim() || "Design exploration",
				author: draft.author.trim() || "Design",
				rationale: draft.rationale.trim(),
				linearIssue: draft.linearIssue.trim() || undefined,
				imageBase64: draft.imageBase64,
			});
			setDraft(EMPTY_DRAFT);
			onOpenChange(false);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Attach Proposed Design</DialogTitle>
					<DialogDescription>
						Compare a Claude, Codex, or Pencil mockup directly alongside{" "}
						<span className="catalog-mono">{entry.scenario.key}</span> (
						{viewport} · {theme}).
					</DialogDescription>
				</DialogHeader>
				{writable ? (
					<ProposalUploadForm
						draft={draft}
						submitting={submitting}
						onPatch={patchDraft}
						onFileChange={(ev) => void handleFileChange(ev)}
						onCancel={() => onOpenChange(false)}
						onSubmit={(ev) => void handleSubmit(ev)}
					/>
				) : (
					<StaticProposalHint
						screenKey={entry.scenario.key}
						viewport={viewport}
						theme={theme}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
