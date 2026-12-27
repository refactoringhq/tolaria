import {
	ArrowsClockwise,
	CheckCircle,
	CloudSlash,
	type Icon,
	Warning,
} from "@phosphor-icons/react";
import { createElement } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { WebSyncState } from "../../hooks/useWebSyncState";
import { type AppLocale, translate } from "../../lib/i18n";
import { isSyncPillBusy, type SyncPillState } from "./syncPillState";

const STATE_ICONS = new Map<SyncPillState, Icon>([
	["connecting", ArrowsClockwise],
	["syncing", ArrowsClockwise],
	["synced", CheckCircle],
	["offline", CloudSlash],
	["conflict", Warning],
]);

const STATE_COLORS = new Map<SyncPillState, string>([
	["offline", "text-[var(--destructive)]"],
	["conflict", "text-[var(--accent-orange)]"],
]);

function stateIcon(state: SyncPillState, busy: boolean) {
	return createElement(STATE_ICONS.get(state) ?? CheckCircle, {
		size: 16,
		className: cn(STATE_COLORS.get(state), busy && "motion-safe:animate-spin"),
	});
}

interface Placement {
	className: string;
	side: "top" | "bottom";
	align: "start" | "end";
	sideOffset: number;
}

const FLOATING: Placement = {
	className:
		"floating-pane-control relative w-auto min-w-0 shrink gap-1.5 rounded-full px-2.5 text-sidebar-foreground",
	side: "top",
	align: "start",
	sideOffset: 8,
};

const IN_BAR: Placement = {
	className: "h-9 gap-1.5 rounded-lg px-2 text-foreground",
	side: "bottom",
	align: "end",
	sideOffset: 4,
};

interface WebSyncControlProps {
	sync: WebSyncState;
	locale: AppLocale;
	/** Flat, in a phone's top bar, instead of floating like the desktop's sync pill. */
	inBar?: boolean;
	testId?: string;
}

/** The desktop's sync pill, with what a browser has to say about the user's changes. */
export function WebSyncControl({
	sync,
	locale,
	inBar = false,
	testId = "status-sync-pill",
}: WebSyncControlProps) {
	const { state, label, description } = sync;
	const placement = inBar ? IN_BAR : FLOATING;
	const busy = isSyncPillBusy(state);
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className={placement.className}
					aria-label={`${translate(locale, "sidebar.chrome.sync")}: ${label}`}
					aria-busy={busy || undefined}
					data-sync={state}
					data-testid={testId}
				>
					{stateIcon(state, busy)}
					<span className="truncate text-xs font-medium">{label}</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				side={placement.side}
				align={placement.align}
				sideOffset={placement.sideOffset}
				className="w-64 p-3 text-[13px] leading-5"
				data-testid="sync-description"
			>
				<p className="m-0">{description}</p>
			</PopoverContent>
		</Popover>
	);
}
