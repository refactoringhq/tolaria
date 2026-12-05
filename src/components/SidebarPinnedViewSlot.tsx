import { Funnel, PushPin, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "../lib/i18n";
import { translate } from "../lib/i18n";
import type { SidebarSelection, ViewFile } from "../types";
import { isSelectionActive } from "../utils/sidebarSelection";
import { NoteTitleIcon } from "./NoteTitleIcon";
import {
	SIDEBAR_ITEM_HOVER_CLASS,
	SIDEBAR_ITEM_PADDING,
} from "./sidebar/sidebarStyles";

function PinnedViewIcon({
	view,
	isActive,
}: {
	view: ViewFile;
	isActive: boolean;
}) {
	if (view.definition.icon)
		return <NoteTitleIcon icon={view.definition.icon} size={16} />;
	return <Funnel size={16} weight={isActive ? "fill" : "regular"} />;
}

export function SidebarPinnedViewSlot({
	view,
	locale,
	selection,
	onSelect,
	onUnpin,
}: {
	view: ViewFile;
	locale: AppLocale;
	selection: SidebarSelection;
	onSelect: (selection: SidebarSelection) => void;
	onUnpin?: () => void;
}) {
	const isActive = isSelectionActive(selection, {
		kind: "view",
		filename: view.filename,
		rootPath: view.rootPath,
	});
	return (
		<div
			className="group/pinned relative shrink-0"
			data-testid="pinned-view-slot"
			style={{ padding: "4px 6px" }}
		>
			<Button
				type="button"
				variant="ghost"
				aria-label={view.definition.name}
				className={`group/sidebar-row h-auto min-h-[32px] w-full cursor-pointer select-none justify-start rounded text-left transition-colors ${isActive ? "bg-[var(--sidebar-item-highlight)] text-foreground shadow-[var(--shadow-sidebar)]" : "text-foreground"} ${SIDEBAR_ITEM_HOVER_CLASS}`}
				style={{
					padding: SIDEBAR_ITEM_PADDING.withCount,
					borderRadius: "var(--radius-xl)",
				}}
				onClick={() =>
					onSelect({
						kind: "view",
						filename: view.filename,
						rootPath: view.rootPath,
					})
				}
			>
				<PinnedViewIcon view={view} isActive={isActive} />
				<span className="min-w-0 flex-1 truncate text-[13px] font-medium">
					{view.definition.name}
				</span>
				<span
					className="shrink-0 text-muted-foreground group-hover/pinned:opacity-0"
					aria-hidden="true"
				>
					<PushPin size={14} weight="fill" />
				</span>
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon-xs"
				aria-label={translate(locale, "sidebar.action.unpinView")}
				title={translate(locale, "sidebar.action.unpinView")}
				className="absolute right-2 top-1/2 z-10 h-5 w-5 -translate-y-1/2 p-0 opacity-0 group-hover/pinned:opacity-100 focus-visible:opacity-100"
				onClick={(event) => {
					event.stopPropagation();
					onUnpin?.();
				}}
			>
				<X size={14} />
			</Button>
		</div>
	);
}
