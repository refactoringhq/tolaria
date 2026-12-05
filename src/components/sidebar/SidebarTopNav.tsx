import { Archive, FileText, Tray } from "@phosphor-icons/react";
import { type AppLocale, translate } from "../../lib/i18n";
import type { SidebarSelection } from "../../types";
import { isSelectionActive } from "../../utils/sidebarSelection";
import { NavItem, SIDEBAR_COUNT_PILL_IDLE_CLASS } from "../SidebarParts";

interface SidebarTopNavProps {
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	showInbox: boolean;
	inboxCount: number;
	activeCount: number;
	archivedCount: number;
	locale?: AppLocale;
	loading?: boolean;
	hideEmpty?: boolean;
	hideAllNotes?: boolean;
}

function showsCountedRow(
	hideEmpty: boolean,
	loading: boolean,
	count: number,
): boolean {
	return !hideEmpty || loading || count > 0;
}

function showsAllNotes(
	hideAllNotes: boolean,
	hideEmpty: boolean,
	loading: boolean,
	count: number,
): boolean {
	return !hideAllNotes && showsCountedRow(hideEmpty, loading, count);
}

function AllNotesNavigation({ options }: { options: SidebarTopNavProps }) {
	const {
		selection,
		onSelect,
		activeCount,
		locale = "en",
		loading = false,
		hideEmpty = false,
		hideAllNotes = false,
	} = options;
	if (!showsAllNotes(hideAllNotes, hideEmpty, loading, activeCount))
		return null;
	return (
		<NavItem
			icon={FileText}
			label={translate(locale, "sidebar.nav.allNotes")}
			count={activeCount}
			countLoading={loading}
			isActive={isSelectionActive(selection, { kind: "filter", filter: "all" })}
			badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
			activeBadgeClassName="bg-primary text-primary-foreground"
			onClick={() => onSelect({ kind: "filter", filter: "all" })}
		/>
	);
}

export function SidebarTopNav(options: SidebarTopNavProps) {
	const {
		selection,
		onSelect,
		showInbox,
		inboxCount,
		archivedCount,
		locale = "en",
		loading = false,
		hideEmpty = false,
	} = options;
	return (
		<div
			className="border-b border-border"
			data-testid="sidebar-top-nav"
			style={{ padding: "4px 6px" }}
		>
			{showInbox && showsCountedRow(hideEmpty, loading, inboxCount) && (
				<NavItem
					icon={Tray}
					label={translate(locale, "sidebar.nav.inbox")}
					count={inboxCount}
					countLoading={loading}
					isActive={isSelectionActive(selection, {
						kind: "filter",
						filter: "inbox",
					})}
					badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
					activeBadgeClassName="bg-primary text-primary-foreground"
					onClick={() => onSelect({ kind: "filter", filter: "inbox" })}
				/>
			)}
			<AllNotesNavigation options={options} />
			{showsCountedRow(hideEmpty, loading, archivedCount) && (
				<NavItem
					icon={Archive}
					label={translate(locale, "sidebar.nav.archive")}
					count={archivedCount}
					countLoading={loading}
					isActive={isSelectionActive(selection, {
						kind: "filter",
						filter: "archived",
					})}
					badgeClassName={SIDEBAR_COUNT_PILL_IDLE_CLASS}
					activeBadgeClassName="bg-primary text-primary-foreground"
					onClick={() => onSelect({ kind: "filter", filter: "archived" })}
				/>
			)}
		</div>
	);
}
