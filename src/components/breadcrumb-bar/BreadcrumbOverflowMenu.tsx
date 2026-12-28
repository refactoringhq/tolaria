import {
	Archive,
	ArrowsInLineHorizontal,
	ArrowsOutLineHorizontal,
	ArrowUUpLeft,
	ClipboardText,
	FileDoc,
	FilePdf,
	FolderOpen,
	GitBranch,
	Link,
	ListBullets,
	MapTrifold,
	Package,
	Trash,
} from "@phosphor-icons/react";
import { useState } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { type AppLocale, translate } from "../../lib/i18n";
import { hasWebAddresses } from "../../lib/sharing/noteAddress";
import type { NoteWidthMode, VaultEntry } from "../../types";
import { isHtmlFileEntry } from "../../utils/filePreview";
import { BreadcrumbOverflowMenuTrigger } from "../BreadcrumbOverflowMenuTrigger";
import { NoteHistoryMenuItem } from "../note-history/NoteHistoryMenuItem";
import type { BreadcrumbBarProps } from "./breadcrumbBarProps";
import { useBreadcrumbTooltipControl } from "./breadcrumbTooltip";

function availableDiffAction(
	showDiffToggle: boolean,
	onToggleDiff: () => void,
): (() => void) | undefined {
	return showDiffToggle ? onToggleDiff : undefined;
}

function noteWidthLabelKey(
	noteWidth: NoteWidthMode = "normal",
): Parameters<typeof translate>[1] {
	return noteWidth === "wide"
		? "editor.toolbar.noteWidthNormal"
		: "editor.toolbar.noteWidthWide";
}

function NoteWidthMenuIcon({
	noteWidth = "normal",
}: {
	noteWidth?: NoteWidthMode;
}) {
	return noteWidth === "wide" ? (
		<ArrowsInLineHorizontal size={16} />
	) : (
		<ArrowsOutLineHorizontal size={16} />
	);
}

function archiveLabelKey(archived: boolean): Parameters<typeof translate>[1] {
	return archived ? "editor.toolbar.restoreArchived" : "editor.toolbar.archive";
}

function archiveAction(
	archived: boolean,
	onArchive?: () => void,
	onUnarchive?: () => void,
): (() => void) | undefined {
	return archived ? onUnarchive : onArchive;
}

function pathAction(
	action: ((path: string) => void) | undefined,
	path: string,
): (() => void) | undefined {
	return action ? () => action(path) : undefined;
}

function entryAction(
	action: ((entry: VaultEntry) => void) | undefined,
	entry: VaultEntry,
): (() => void) | undefined {
	return action ? () => action(entry) : undefined;
}

function ArchiveMenuIcon({ archived }: { archived: boolean }) {
	return archived ? <ArrowUUpLeft size={16} /> : <Archive size={16} />;
}

function neighborhoodAction(
	entry: VaultEntry,
	onEnterNeighborhood?: (entry: VaultEntry) => void,
): (() => void) | undefined {
	return onEnterNeighborhood ? () => onEnterNeighborhood(entry) : undefined;
}

type BreadcrumbOverflowMenuProps = Pick<
	BreadcrumbBarProps,
	| "entry"
	| "showDiffToggle"
	| "onToggleDiff"
	| "noteWidth"
	| "onToggleNoteWidth"
	| "showTableOfContents"
	| "onToggleTableOfContents"
	| "onRevealFile"
	| "onCopyFilePath"
	| "onCopyDeepLink"
	| "onCopyGitUrl"
	| "onExportPdf"
	| "onExportDocument"
	| "onArchive"
	| "onUnarchive"
	| "onDelete"
	| "onEnterNeighborhood"
> & {
	showResponsiveActions: boolean;
	locale: AppLocale;
};

export function BreadcrumbOverflowMenu(options: BreadcrumbOverflowMenuProps) {
	const { entry, onExportPdf, locale } = options;
	const showMarkdownActions = !isHtmlFileEntry(entry);
	const runDiffAction = availableDiffAction(
		options.showDiffToggle,
		options.onToggleDiff,
	);
	const moreActionsLabel = translate(locale, "editor.toolbar.moreActions");
	const tooltipControl = useBreadcrumbTooltipControl(moreActionsLabel);
	const [menuOpen, setMenuOpen] = useState(false);

	return (
		<DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
			<BreadcrumbOverflowMenuTrigger
				label={moreActionsLabel}
				setMenuOpen={setMenuOpen}
				tooltipControl={tooltipControl}
			/>
			<DropdownMenuContent align="end" className="min-w-44">
				<DropdownMenuItem disabled={!runDiffAction} onSelect={runDiffAction}>
					<GitBranch size={16} />
					{translate(locale, "editor.toolbar.gitDiff")}
				</DropdownMenuItem>
				<NoteHistoryMenuItem
					path={entry.path}
					visible={showMarkdownActions}
					locale={locale}
				/>
				<DropdownMenuItem disabled={!onExportPdf} onSelect={onExportPdf}>
					<FilePdf size={16} />
					{translate(locale, "editor.toolbar.exportPdf")}
				</DropdownMenuItem>
				<DocumentExportMenuItems
					onExportDocument={options.onExportDocument}
					visible={showMarkdownActions}
					locale={locale}
				/>
				<ResponsiveOverflowItems
					{...options}
					visible={options.showResponsiveActions}
					showMarkdownActions={showMarkdownActions}
				/>
				<NoteManagementMenuItems
					{...options}
					showMarkdownActions={showMarkdownActions}
				/>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** Word and Textbundle export, next to PDF, as Bear and iA Writer place them. */
function DocumentExportMenuItems({
	onExportDocument,
	visible,
	locale,
}: Pick<BreadcrumbBarProps, "onExportDocument"> & {
	visible: boolean;
	locale: AppLocale;
}) {
	if (!visible || !onExportDocument) return null;
	return (
		<>
			<DropdownMenuItem onSelect={() => onExportDocument("docx")}>
				<FileDoc size={16} />
				{translate(locale, "editor.toolbar.exportWord")}
			</DropdownMenuItem>
			<DropdownMenuItem onSelect={() => onExportDocument("textbundle")}>
				<Package size={16} />
				{translate(locale, "editor.toolbar.exportTextbundle")}
			</DropdownMenuItem>
		</>
	);
}

/** Link copying, archiving and deleting: the menu's closing group. */
function NoteManagementMenuItems(
	options: BreadcrumbOverflowMenuProps & { showMarkdownActions: boolean },
) {
	const { entry, onDelete, locale } = options;
	const runCopyDeepLinkAction = entryAction(options.onCopyDeepLink, entry);
	const runArchiveAction = archiveAction(
		entry.archived,
		options.onArchive,
		options.onUnarchive,
	);
	return (
		<>
			<DropdownMenuItem
				disabled={!runCopyDeepLinkAction}
				onSelect={runCopyDeepLinkAction}
			>
				<Link size={16} />
				{translate(
					locale,
					hasWebAddresses()
						? "sharing.link.copy"
						: "editor.toolbar.copyNoteDeepLink",
				)}
			</DropdownMenuItem>
			<CopyGitUrlMenuItem
				action={entryAction(options.onCopyGitUrl, entry)}
				locale={locale}
			/>
			{options.showMarkdownActions && (
				<DropdownMenuItem
					disabled={!runArchiveAction}
					onSelect={runArchiveAction}
				>
					<ArchiveMenuIcon archived={entry.archived} />
					{translate(locale, archiveLabelKey(entry.archived))}
				</DropdownMenuItem>
			)}
			<DropdownMenuItem
				disabled={!onDelete}
				variant="destructive"
				onSelect={onDelete}
			>
				<Trash size={16} />
				{translate(locale, "editor.toolbar.delete")}
			</DropdownMenuItem>
		</>
	);
}

/** The toolbar actions that move into the menu when the bar is too narrow to show them. */
type ResponsiveOverflowItemsProps = Pick<
	BreadcrumbBarProps,
	| "entry"
	| "noteWidth"
	| "onToggleNoteWidth"
	| "showTableOfContents"
	| "onToggleTableOfContents"
	| "onRevealFile"
	| "onCopyFilePath"
	| "onEnterNeighborhood"
> & {
	visible: boolean;
	showMarkdownActions: boolean;
	locale: AppLocale;
};

function ResponsiveOverflowItems(options: ResponsiveOverflowItemsProps) {
	const { entry, visible, showMarkdownActions, locale } = options;
	if (!visible) return null;
	return (
		<>
			{showMarkdownActions && <MarkdownLayoutMenuItems {...options} />}
			<FilePathMenuItems
				entry={entry}
				onRevealFile={options.onRevealFile}
				onCopyFilePath={options.onCopyFilePath}
				locale={locale}
			/>
		</>
	);
}

/** Neighborhood, note width and table of contents: Markdown notes only. */
function MarkdownLayoutMenuItems(options: ResponsiveOverflowItemsProps) {
	const { noteWidth, onToggleNoteWidth, onToggleTableOfContents, locale } =
		options;
	const runNeighborhoodAction = neighborhoodAction(
		options.entry,
		options.onEnterNeighborhood,
	);
	const tableOfContentsKey = options.showTableOfContents
		? "editor.toolbar.closeTableOfContents"
		: "editor.toolbar.openTableOfContents";
	return (
		<>
			<DropdownMenuItem
				disabled={!runNeighborhoodAction}
				onSelect={runNeighborhoodAction}
			>
				<MapTrifold size={16} />
				{translate(locale, "editor.toolbar.openNeighborhood")}
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={!onToggleNoteWidth}
				onSelect={onToggleNoteWidth}
			>
				<NoteWidthMenuIcon noteWidth={noteWidth} />
				{translate(locale, noteWidthLabelKey(noteWidth))}
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={!onToggleTableOfContents}
				onSelect={onToggleTableOfContents}
			>
				<ListBullets size={16} />
				{translate(locale, tableOfContentsKey)}
			</DropdownMenuItem>
		</>
	);
}

function FilePathMenuItems({
	entry,
	onRevealFile,
	onCopyFilePath,
	locale,
}: Pick<BreadcrumbBarProps, "entry" | "onRevealFile" | "onCopyFilePath"> & {
	locale: AppLocale;
}) {
	const runRevealAction = pathAction(onRevealFile, entry.path);
	const runCopyPathAction = pathAction(onCopyFilePath, entry.path);
	return (
		<>
			<DropdownMenuItem disabled={!runRevealAction} onSelect={runRevealAction}>
				<FolderOpen size={16} />
				{translate(locale, "editor.toolbar.revealFile")}
			</DropdownMenuItem>
			<DropdownMenuItem
				disabled={!runCopyPathAction}
				onSelect={runCopyPathAction}
			>
				<ClipboardText size={16} />
				{translate(locale, "editor.toolbar.copyFilePath")}
			</DropdownMenuItem>
		</>
	);
}

function CopyGitUrlMenuItem({
	action,
	locale,
}: {
	action: (() => void) | undefined;
	locale: AppLocale;
}) {
	if (!action) return null;
	return (
		<DropdownMenuItem onSelect={action}>
			<GitBranch size={16} />
			{translate(locale, "editor.toolbar.copyNoteGitUrl")}
		</DropdownMenuItem>
	);
}
