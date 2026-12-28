interface PillPlacement {
	className: string;
	/** Where the pill's explanation comes up. */
	side: "top" | "bottom";
	align: "start" | "end";
	sideOffset: number;
}

const FLOATING: PillPlacement = {
	className:
		"floating-pane-control relative w-auto min-w-0 shrink gap-1.5 rounded-full px-2.5 text-sidebar-foreground",
	side: "top",
	align: "start",
	sideOffset: 8,
};

const IN_BAR: PillPlacement = {
	className: "h-9 gap-1.5 rounded-lg px-2 text-foreground",
	side: "bottom",
	align: "end",
	sideOffset: 4,
};

export interface PlacedPill {
	/** Flat, in a phone's top bar, instead of floating like the desktop's sync pill. */
	inBar?: boolean;
	testId?: string;
}

export const pillPlacement = (inBar: boolean): PillPlacement =>
	inBar ? IN_BAR : FLOATING;
