import { ArrowUpRight } from "@phosphor-icons/react";
import type { VaultEntry } from "../../types";
import { NoteTitleIcon } from "../NoteTitleIcon";
import { useBacklinkPreview } from "./BacklinkPreview";
import { StatusSuffix } from "./LinkButton";
import { entryStatusTitle } from "./shared";

export interface BacklinkItem {
	entry: VaultEntry;
	context: string | null;
}

function BacklinkEntry({
	entry,
	context,
	onNavigate,
}: {
	entry: VaultEntry;
	context: string | null;
	onNavigate: (target: string) => void;
}) {
	const isDimmed = entry.archived;
	const preview = useBacklinkPreview(entry);
	return (
		<>
			<button
				type="button"
				{...preview.trigger}
				className="flex w-full cursor-pointer flex-col items-start gap-0.5 border-none bg-transparent p-0 text-left hover:underline"
				onClick={() => {
					preview.close();
					onNavigate(entry.title);
				}}
				title={entryStatusTitle(entry)}
			>
				<span
					className="flex items-center gap-1 text-xs text-[var(--accent-blue)]"
					style={isDimmed ? { color: "var(--muted-foreground)" } : undefined}
				>
					<NoteTitleIcon icon={entry.icon} size={14} />
					{entry.title}
					<StatusSuffix isArchived={entry.archived} />
				</span>
				{context && (
					<span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
						{context}
					</span>
				)}
			</button>
			{preview.card}
		</>
	);
}

export function BacklinksPanel({
	backlinks,
	onNavigate,
}: {
	backlinks: BacklinkItem[];
	onNavigate: (target: string) => void;
}) {
	if (backlinks.length === 0) return null;

	return (
		<div>
			<h4 className="font-mono-overline mb-2 flex items-center gap-1 text-muted-foreground">
				<ArrowUpRight size={12} className="shrink-0" />
				Backlinks
			</h4>
			<div className="flex flex-col gap-1.5" data-testid="backlinks-list">
				{backlinks.map(({ entry, context }) => (
					<BacklinkEntry
						key={entry.path}
						entry={entry}
						context={context}
						onNavigate={onNavigate}
					/>
				))}
			</div>
		</div>
	);
}
