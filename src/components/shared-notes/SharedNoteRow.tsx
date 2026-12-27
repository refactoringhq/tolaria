import { Vault } from "@phosphor-icons/react";
import type {
	ComponentType,
	CSSProperties,
	KeyboardEvent,
	SVGAttributes,
} from "react";
import { cn } from "@/lib/utils";
import { getTypeColor, getTypeLightColor } from "../../utils/typeColors";
import { NoteBookmarkRetraction } from "../note-item/NoteBookmarkRetraction";
import { getTypeIcon } from "../note-item/noteItemMetadata";
import { isWholeVault, type SharedRow } from "./sharedRows";

interface SharedNoteRowProps {
	row: SharedRow;
	index: number;
	/** It is the note beside the list. */
	selected: boolean;
	onOpen: (row: SharedRow) => void;
}

const DEFAULT_TYPE = "Note";

function rowStyle(type: string, selected: boolean): CSSProperties {
	if (!selected) return { padding: "14px 16px" };
	return {
		padding: "14px 16px 14px 13px",
		borderLeftColor: getTypeColor(type),
		backgroundColor: getTypeLightColor(type),
	};
}

function openOnKey(event: KeyboardEvent<HTMLDivElement>): void {
	if (event.key !== "Enter" && event.key !== " ") return;
	event.preventDefault();
	event.currentTarget.click();
}

function RowIcon({
	TypeIcon,
	type,
}: {
	TypeIcon: ComponentType<SVGAttributes<SVGSVGElement>>;
	type: string;
}) {
	return (
		<TypeIcon
			width={14}
			height={14}
			className="absolute right-3 top-2.5"
			style={{ color: getTypeColor(type) }}
			data-testid="type-icon"
		/>
	);
}

/**
 * One row of "Shared with me", in the look of the note list's rows. In place of the snippet and
 * the date it says who shared it and what may be done with it.
 */
export function SharedNoteRow({
	row,
	index,
	selected,
	onOpen,
}: SharedNoteRowProps) {
	const { entry, share, title, detail } = row;
	const type = entry?.isA ?? DEFAULT_TYPE;
	return (
		<div data-item-index={index}>
			<div
				role="option"
				tabIndex={-1}
				aria-selected={selected}
				className={cn(
					"relative w-full cursor-pointer border-0 border-b border-[var(--border)] bg-transparent p-0 text-left transition-colors",
					selected ? "border-l-[3px]" : "hover:bg-muted",
				)}
				style={rowStyle(type, selected)}
				data-note-path={share.scope}
				onClick={() => onOpen(row)}
				onKeyDown={openOnKey}
			>
				{selected && <NoteBookmarkRetraction />}
				<RowIcon
					TypeIcon={
						isWholeVault(share) ? Vault : getTypeIcon(entry?.isA ?? null)
					}
					type={type}
				/>
				<div className="space-y-2" data-testid="note-content-stack">
					<div
						className={cn(
							"truncate pr-5 text-[13px] text-foreground",
							selected ? "font-semibold" : "font-medium",
						)}
						data-testid="note-title-row"
					>
						{title}
					</div>
					<div
						className="text-[12px] leading-[1.5] text-muted-foreground"
						data-testid="note-snippet"
					>
						{detail}
					</div>
				</div>
			</div>
		</div>
	);
}
