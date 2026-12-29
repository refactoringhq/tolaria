import {
	ArrowsInLineHorizontal,
	ArrowsOutLineHorizontal,
	FilePdf,
	type Icon,
	Link,
	ListBullets,
	SignOut,
} from "@phosphor-icons/react";
import { useState } from "react";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { type TranslationKey, translate } from "../../lib/i18n";
import { askToLeave } from "../../lib/sharing/leavingShare";
import { isHtmlFileEntry } from "../../utils/filePreview";
import { BreadcrumbOverflowMenuTrigger } from "../BreadcrumbOverflowMenuTrigger";
import type { BreadcrumbBarProps } from "../breadcrumb-bar/breadcrumbBarProps";
import { useBreadcrumbTooltipControl } from "../breadcrumb-bar/breadcrumbTooltip";
import { useGivenShare } from "../sharing/useGivenShare";

type GuestNoteMenuProps = Pick<
	BreadcrumbBarProps,
	| "entry"
	| "locale"
	| "noteWidth"
	| "onCopyDeepLink"
	| "onExportPdf"
	| "onToggleNoteWidth"
	| "onToggleTableOfContents"
	| "showTableOfContents"
> & {
	/** Also what the bar has no room for. */
	showResponsiveActions: boolean;
};

interface MenuAction {
	icon: Icon;
	label: TranslationKey;
	run?: () => void;
}

function widthAction({
	noteWidth,
	onToggleNoteWidth,
}: GuestNoteMenuProps): MenuAction {
	return noteWidth === "wide"
		? {
				icon: ArrowsInLineHorizontal,
				label: "editor.toolbar.noteWidthNormal",
				run: onToggleNoteWidth,
			}
		: {
				icon: ArrowsOutLineHorizontal,
				label: "editor.toolbar.noteWidthWide",
				run: onToggleNoteWidth,
			};
}

function contentsAction({
	showTableOfContents,
	onToggleTableOfContents,
}: GuestNoteMenuProps): MenuAction {
	return {
		icon: ListBullets,
		label: showTableOfContents
			? "editor.toolbar.closeTableOfContents"
			: "editor.toolbar.openTableOfContents",
		run: onToggleTableOfContents,
	};
}

function menuActions(options: GuestNoteMenuProps): MenuAction[] {
	const { entry, onCopyDeepLink, onExportPdf, showResponsiveActions } = options;
	const responsive = showResponsiveActions && !isHtmlFileEntry(entry);
	return [
		{ icon: FilePdf, label: "editor.toolbar.exportPdf", run: onExportPdf },
		...(responsive ? [widthAction(options), contentsAction(options)] : []),
		{
			icon: Link,
			label: "sharing.link.copy",
			run: onCopyDeepLink && (() => onCopyDeepLink(entry)),
		},
	];
}

/** Nobody can leave what they only see through a public link. */
function useLeaveActions({ entry }: GuestNoteMenuProps): MenuAction[] {
	const given = useGivenShare(entry.path);
	if (!given) return [];
	return [
		{
			icon: SignOut,
			label: "sharing.leave.note",
			run: () => askToLeave(given, entry.title),
		},
	];
}

/** The note's "…" menu for a guest: only what one can do with a single note of someone else. */
export function GuestNoteMenu(options: GuestNoteMenuProps) {
	const { locale = "en" } = options;
	const actions = [...menuActions(options), ...useLeaveActions(options)];
	const label = translate(locale, "editor.toolbar.moreActions");
	const tooltipControl = useBreadcrumbTooltipControl(label);
	const [open, setOpen] = useState(false);
	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<BreadcrumbOverflowMenuTrigger
				label={label}
				setMenuOpen={setOpen}
				tooltipControl={tooltipControl}
			/>
			<DropdownMenuContent align="end" className="min-w-44">
				{actions.map(({ icon: ActionIcon, label: key, run }) => (
					<DropdownMenuItem key={key} disabled={!run} onSelect={run}>
						<ActionIcon size={16} />
						{translate(locale, key)}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
