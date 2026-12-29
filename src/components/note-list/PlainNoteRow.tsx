import type {
	ComponentType,
	CSSProperties,
	KeyboardEvent,
	MouseEventHandler,
	SVGAttributes,
} from "react";
import { cn } from "@/lib/utils";
import type { VaultEntry } from "../../types";
import { getTypeColor, getTypeLightColor } from "../../utils/typeColors";
import { NoteBookmarkRetraction } from "../note-item/NoteBookmarkRetraction";
import { getTypeIcon } from "../note-item/noteItemMetadata";

type RowIcon = ComponentType<SVGAttributes<SVGSVGElement>>;

/** What a row looks like: the note's type, as the vault's document about the type styles it. */
interface RowLook {
	/** The note's type; null for a note without one. */
	type: string | null;
	typeDocument?: Pick<VaultEntry, "icon" | "color"> | null;
	/** In place of the type's icon. */
	icon?: RowIcon;
}

interface PlainNoteRowProps extends RowLook {
	title: string;
	/** Stands where the note list has the snippet and the date. */
	detail: string;
	path: string;
	index: number;
	/** It is the note beside the list. */
	selected: boolean;
	onOpen: () => void;
	/** Opens the row's own menu, where it has one. */
	onContextMenu?: MouseEventHandler<HTMLDivElement>;
}

const DEFAULT_TYPE = "Note";

function rowStyle(
	{ type, typeDocument }: RowLook,
	selected: boolean,
): CSSProperties {
	if (!selected) return { padding: "14px 16px" };
	const color = typeDocument?.color;
	return {
		padding: "14px 16px 14px 13px",
		borderLeftColor: getTypeColor(type ?? DEFAULT_TYPE, color),
		backgroundColor: getTypeLightColor(type ?? DEFAULT_TYPE, color),
	};
}

function openOnKey(event: KeyboardEvent<HTMLDivElement>): void {
	if (event.key !== "Enter" && event.key !== " ") return;
	event.preventDefault();
	event.currentTarget.click();
}

interface RowMark {
	TypeIcon: RowIcon;
	color: string;
}

function rowMark({ type, typeDocument, icon }: RowLook): RowMark {
	return {
		TypeIcon: icon ?? getTypeIcon(type, typeDocument?.icon),
		color: getTypeColor(type ?? DEFAULT_TYPE, typeDocument?.color),
	};
}

function RowIconMark({ TypeIcon, color }: RowMark) {
	return (
		<TypeIcon
			width={14}
			height={14}
			className="absolute right-3 top-2.5"
			style={{ color }}
			data-testid="type-icon"
		/>
	);
}

function RowText({
	title,
	detail,
	selected,
}: Pick<PlainNoteRowProps, "title" | "detail" | "selected">) {
	return (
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
	);
}

/** One row of a `PlainNoteList`, in the look of the note list's rows. */
export function PlainNoteRow({
	title,
	detail,
	path,
	index,
	selected,
	onOpen,
	onContextMenu,
	...look
}: PlainNoteRowProps) {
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
				style={rowStyle(look, selected)}
				data-note-path={path}
				onClick={onOpen}
				onContextMenu={onContextMenu}
				onKeyDown={openOnKey}
			>
				{selected && <NoteBookmarkRetraction />}
				<RowIconMark {...rowMark(look)} />
				<RowText title={title} detail={detail} selected={selected} />
			</div>
		</div>
	);
}
