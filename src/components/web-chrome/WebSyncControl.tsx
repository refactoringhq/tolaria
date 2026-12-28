import { CloudSlash, Warning } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import type { WebSyncProblem } from "../../hooks/useWebSyncState";
import { type AppLocale, translate } from "../../lib/i18n";
import type { SyncProblem } from "./syncPillState";

const PROBLEM_ICONS: ReadonlyMap<SyncProblem, ReactNode> = new Map([
	["offline", <CloudSlash size={16} className="text-[var(--destructive)]" />],
	["conflict", <Warning size={16} className="text-[var(--accent-orange)]" />],
	["unsent", <CloudSlash size={16} className="text-[var(--destructive)]" />],
]);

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
	problem: WebSyncProblem;
	locale: AppLocale;
	/** Flat, in a phone's top bar, instead of floating like the desktop's sync pill. */
	inBar?: boolean;
	testId?: string;
}

/** A problem with the user's changes, in the look of the desktop's sync pill. */
export function WebSyncControl({
	problem: { kind, label, description },
	locale,
	inBar = false,
	testId = "status-sync-pill",
}: WebSyncControlProps) {
	const placement = inBar ? IN_BAR : FLOATING;
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className={placement.className}
					aria-label={`${translate(locale, "sidebar.chrome.sync")}: ${label}`}
					data-sync={kind}
					data-testid={testId}
				>
					{PROBLEM_ICONS.get(kind)}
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
