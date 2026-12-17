import {
	File,
	FileDashed,
	FilePdf,
	FileText,
	ImageSquare,
	SpeakerHigh,
	Video,
} from "@phosphor-icons/react";
import type { ComponentType, ReactNode, SVGAttributes } from "react";
import { cn } from "@/lib/utils";
import { useAppLocale, useDateDisplayFormat } from "../hooks/useAppPreferences";
import { type TranslationKey, translate } from "../lib/i18n";
import type { NoteStatus, VaultEntry } from "../types";
import { formatTimestampForDateDisplay } from "../utils/dateDisplay";
import type { FilePreviewKind } from "../utils/filePreview";
import { getDisplayDate } from "../utils/noteListHelpers";
import { workspaceForEntry } from "../utils/workspaces";
import { ConflictCopyBadge } from "./ConflictCopyBadge";
import { NoteTitleIcon } from "./NoteTitleIcon";
import { ChangeNoteContent } from "./note-item/ChangeNoteContent";
import { NoteBookmarkRetraction } from "./note-item/NoteBookmarkRetraction";
import {
	getTypeIcon,
	hasMultipleWorkspaces,
} from "./note-item/noteItemMetadata";
import {
	type NoteItemProps,
	type NoteItemSurfaceProps,
	noteItemAppearance,
	resolveDisplayProps,
	resolveNoteItemSurfaceProps,
} from "./note-item/noteItemSurface";
import { PropertyChips } from "./note-item/PropertyChips";
import {
	HIDE_CREATED_TIME,
	HIDE_MODIFIED_TIME,
} from "./note-list/noteListMetadata";
import { WorkspaceInitialsBadge } from "./WorkspaceInitialsBadge";

type VisibleNoteStatus = Exclude<NoteStatus, "clean">;

type StatusDotAppearance = {
	color: string;
	testId: string;
	titleKey: TranslationKey;
};

const NOTE_STATUS_DOT: Record<VisibleNoteStatus, StatusDotAppearance> = {
	pendingSave: {
		color: "var(--accent-green)",
		testId: "pending-save-indicator",
		titleKey: "noteList.statusDot.saving",
	},
	unsaved: {
		color: "var(--accent-green)",
		testId: "unsaved-indicator",
		titleKey: "noteList.statusDot.saving",
	},
	new: {
		color: "var(--accent-green)",
		testId: "new-indicator",
		titleKey: "noteList.statusDot.new",
	},
	modified: {
		color: "var(--accent-orange)",
		testId: "modified-indicator",
		titleKey: "noteList.statusDot.modified",
	},
};

function hasStatusDot(noteStatus: NoteStatus): noteStatus is VisibleNoteStatus {
	return noteStatus !== "clean";
}

function StatusDot({ noteStatus }: { noteStatus: VisibleNoteStatus }) {
	const locale = useAppLocale();
	const dot = Reflect.get(NOTE_STATUS_DOT, noteStatus) as StatusDotAppearance;
	return (
		<span
			className="mr-1.5 inline-block align-middle"
			style={{
				width: 6,
				height: 6,
				borderRadius: "50%",
				background: dot.color,
				verticalAlign: "middle",
			}}
			data-testid={dot.testId}
			title={translate(locale, dot.titleKey)}
		/>
	);
}

function StateBadge({ archived }: { archived: boolean }) {
	if (archived) {
		return (
			<span
				className="ml-1.5 inline-block align-middle text-muted-foreground"
				style={{
					fontSize: 9,
					fontWeight: 500,
					background: "var(--muted)",
					borderRadius: 4,
					padding: "1px 4px",
					verticalAlign: "middle",
				}}
			>
				ARCHIVED
			</span>
		);
	}
	return null;
}

function renderWorkspaceBadge(entry: VaultEntry, allEntries: VaultEntry[]) {
	const workspace = workspaceForEntry(entry);
	if (!workspace || !hasMultipleWorkspaces(allEntries)) return null;
	return (
		<WorkspaceInitialsBadge
			workspace={workspace}
			className="-mr-1.5"
			testId="workspace-badge"
		/>
	);
}

function NoteTypeIndicator({
	TypeIcon,
	typeColor,
	filePreviewKind,
}: {
	TypeIcon: ComponentType<SVGAttributes<SVGSVGElement>>;
	typeColor: string;
	filePreviewKind?: FilePreviewKind;
}) {
	return (
		<TypeIcon
			width={14}
			height={14}
			className="absolute right-3 top-2.5"
			style={{ color: typeColor }}
			data-testid="type-icon"
			data-file-preview-kind={filePreviewKind}
		/>
	);
}

function NoteSnippet({ snippet }: { snippet?: string | null }) {
	if (!snippet) return null;

	return (
		<div
			className="text-[12px] leading-[1.5] text-muted-foreground"
			data-testid="note-snippet"
			style={{
				display: "-webkit-box",
				WebkitLineClamp: 2,
				WebkitBoxOrient: "vertical",
				overflow: "hidden",
			}}
		>
			{snippet}
		</div>
	);
}

function NotePropertySection({
	entry,
	displayProps,
	allEntries,
	typeEntryMap,
	onClickNote,
}: {
	entry: VaultEntry;
	displayProps: string[];
	allEntries: VaultEntry[];
	typeEntryMap: Record<string, VaultEntry>;
	onClickNote: NoteItemProps["onClickNote"];
}) {
	if (displayProps.length === 0) return null;

	return (
		<PropertyChips
			entry={entry}
			displayProps={displayProps}
			allEntries={allEntries}
			typeEntryMap={typeEntryMap}
			onOpenNote={onClickNote}
		/>
	);
}

function InteractiveNoteDetails({
	entry,
	noteStatus,
	isSelected,
	displayProps,
	allEntries,
	typeEntryMap,
	onClickNote,
}: {
	entry: VaultEntry;
	noteStatus: NoteStatus;
	isSelected: boolean;
	displayProps: string[];
	allEntries: VaultEntry[];
	typeEntryMap: Record<string, VaultEntry>;
	onClickNote: NoteItemProps["onClickNote"];
}) {
	return (
		<>
			<NoteTitleRow
				entry={entry}
				isBinary={false}
				isSelected={isSelected}
				noteStatus={noteStatus}
			/>
			<NoteSnippet snippet={entry.snippet} />
			<NotePropertySection
				entry={entry}
				displayProps={displayProps}
				allEntries={allEntries}
				typeEntryMap={typeEntryMap}
				onClickNote={onClickNote}
			/>
			<NoteDateRow
				entry={entry}
				allEntries={allEntries}
				displayProps={displayProps}
			/>
		</>
	);
}

function resolveNoteTypeIcon(
	entry: VaultEntry,
	previewKind: FilePreviewKind | null,
	customIcon?: string | null,
): ComponentType<SVGAttributes<SVGSVGElement>> {
	if (previewKind === "image") return ImageSquare;
	if (previewKind === "pdf") return FilePdf;
	if (previewKind === "audio") return SpeakerHigh;
	if (previewKind === "video") return Video;
	if (entry.fileKind && entry.fileKind !== "markdown")
		return getFileKindIcon(entry.fileKind);
	return getTypeIcon(entry.isA, customIcon);
}

type StandardNoteProps = {
	entry: VaultEntry;
	appearance: ReturnType<typeof noteItemAppearance>;
	noteStatus: NoteStatus;
	isSelected: boolean;
	displayProps: string[];
	allEntries: VaultEntry[];
	typeEntryMap: Record<string, VaultEntry>;
	onClickNote: NoteItemProps["onClickNote"];
};

function StandardNoteContent({ appearance, ...details }: StandardNoteProps) {
	const { entry, isSelected, noteStatus, typeEntryMap } = details;
	const { isBinary, isUnavailableBinary, typeColor, previewKind } = appearance;
	const type = typeEntryMap[entry.isA ?? ""];
	const TypeIcon = resolveNoteTypeIcon(entry, previewKind, type?.icon);

	return (
		<>
			<NoteTypeIndicator
				TypeIcon={TypeIcon}
				typeColor={typeColor}
				filePreviewKind={previewKind ?? undefined}
			/>
			<div className="space-y-2" data-testid="note-content-stack">
				{isBinary ? (
					<NoteTitleRow
						entry={entry}
						isBinary={isUnavailableBinary}
						isSelected={isSelected}
						noteStatus={noteStatus}
					/>
				) : (
					<InteractiveNoteDetails {...details} />
				)}
			</div>
		</>
	);
}

function NoteTitleRow({
	entry,
	isBinary,
	isSelected,
	noteStatus,
}: {
	entry: VaultEntry;
	isBinary: boolean;
	isSelected: boolean;
	noteStatus: NoteStatus;
}) {
	return (
		<div
			className={cn(
				"truncate pr-5 text-[13px]",
				isBinary ? "text-muted-foreground" : "text-foreground",
				isSelected && !isBinary ? "font-semibold" : "font-medium",
			)}
			data-testid="note-title-row"
		>
			{hasStatusDot(noteStatus) && !isBinary && (
				<StatusDot noteStatus={noteStatus} />
			)}
			<NoteTitleIcon
				icon={entry.icon}
				size={15}
				className="mr-1"
				testId="note-title-icon"
			/>
			{entry.title}
			{!isBinary && <StateBadge archived={entry.archived} />}
			{!isBinary && <ConflictCopyBadge path={entry.path} />}
		</div>
	);
}

function NoteDateRow({
	entry,
	allEntries,
	displayProps,
}: {
	entry: VaultEntry;
	allEntries: VaultEntry[];
	displayProps: string[];
}) {
	const dateDisplayFormat = useDateDisplayFormat("note-list");
	const locale = useAppLocale();
	const modifiedLabel = displayProps.includes(HIDE_MODIFIED_TIME)
		? ""
		: formatTimestampForDateDisplay(
				getDisplayDate(entry),
				dateDisplayFormat,
				locale,
			);
	const createdLabel =
		entry.createdAt && !displayProps.includes(HIDE_CREATED_TIME)
			? translate(locale, "noteList.createdDate", {
					date: formatTimestampForDateDisplay(
						entry.createdAt,
						dateDisplayFormat,
						locale,
					),
				})
			: null;
	const workspaceBadge = renderWorkspaceBadge(entry, allEntries);

	const hasDate = Boolean(modifiedLabel || createdLabel);
	if (!hasDate && !workspaceBadge) return null;

	return (
		<div
			className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-[10px] text-muted-foreground"
			data-testid="note-date-row"
		>
			<span>{modifiedLabel}</span>
			<span className="flex min-w-0 items-center justify-end gap-1.5 text-right">
				{createdLabel && <span>{createdLabel}</span>}
				{workspaceBadge}
			</span>
		</div>
	);
}

function getFileKindIcon(
	fileKind: string | undefined,
): ComponentType<SVGAttributes<SVGSVGElement>> {
	if (fileKind === "text") return File;
	if (fileKind === "binary") return FileDashed;
	return FileText;
}

function NoteItemRow({
	surfaceProps,
	entryPath,
	isSelected,
	isMultiSelected,
	isHighlighted,
	changeStatus,
	children,
}: {
	surfaceProps: NoteItemSurfaceProps;
	entryPath: string;
	isSelected: boolean;
	isMultiSelected: boolean;
	isHighlighted: boolean;
	changeStatus: NoteItemProps["changeStatus"];
	children: ReactNode;
}) {
	return (
		<div
			role="option"
			tabIndex={-1}
			aria-selected={isSelected || isMultiSelected}
			className={surfaceProps.className}
			draggable={surfaceProps.draggable}
			style={surfaceProps.style}
			onClick={surfaceProps.onClick}
			onKeyDown={(event) => {
				if (event.key === "Enter" || event.key === " ")
					event.currentTarget.click();
			}}
			onContextMenu={surfaceProps.onContextMenu}
			onDragStart={surfaceProps.onDragStart}
			onMouseEnter={surfaceProps.onMouseEnter}
			data-testid={surfaceProps.testId}
			data-highlighted={isHighlighted || undefined}
			data-note-path={entryPath}
			data-change-status={changeStatus}
			title={surfaceProps.title}
		>
			{children}
		</div>
	);
}

function NoteItemContent(
	options: StandardNoteProps & Pick<NoteItemProps, "changeStatus">,
) {
	const { changeStatus, ...standard } = options;
	if (changeStatus) {
		return (
			<ChangeNoteContent
				entry={standard.entry}
				changeStatus={changeStatus}
				isSelected={standard.isSelected}
				isDeletedChange={changeStatus === "deleted"}
			/>
		);
	}

	return <StandardNoteContent {...standard} />;
}

export function NoteItem(options: NoteItemProps) {
	const {
		entry,
		isSelected,
		isMultiSelected = false,
		isHighlighted = false,
		noteStatus = "clean",
		changeStatus,
		typeEntryMap,
		allEntries,
		displayPropsOverride,
		onClickNote,
	} = options;
	const appearance = noteItemAppearance(entry, typeEntryMap);
	const displayProps = resolveDisplayProps(
		entry,
		typeEntryMap,
		displayPropsOverride,
	);
	const surfaceProps = resolveNoteItemSurfaceProps({
		...options,
		...appearance,
		isMultiSelected,
		isHighlighted,
	});

	return (
		<NoteItemRow
			surfaceProps={surfaceProps}
			entryPath={entry.path}
			isSelected={isSelected}
			isMultiSelected={isMultiSelected}
			isHighlighted={isHighlighted}
			changeStatus={changeStatus}
		>
			{isSelected && !isMultiSelected && <NoteBookmarkRetraction />}
			<NoteItemContent
				entry={entry}
				appearance={appearance}
				isSelected={isSelected}
				noteStatus={noteStatus}
				changeStatus={changeStatus}
				displayProps={displayProps}
				allEntries={allEntries ?? [entry]}
				typeEntryMap={typeEntryMap}
				onClickNote={onClickNote}
			/>
		</NoteItemRow>
	);
}
