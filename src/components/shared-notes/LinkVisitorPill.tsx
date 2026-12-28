import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	initials,
	userColor,
} from "../../../packages/collab-client/src/presence";
import { type AppLocale, translate } from "../../lib/i18n";

/** Tells someone who edits through a public link by which name the others see them. */
export function LinkVisitorPill({ locale }: { locale: AppLocale }) {
	const name = translate(locale, "collab.presence.linkVisitorShort");
	const label = translate(locale, "sharedNotes.visitor.label");
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="floating-pane-control relative w-auto min-w-0 shrink gap-1.5 rounded-full pl-1 pr-2.5 text-sidebar-foreground"
					data-testid="link-visitor-pill"
				>
					<span
						aria-hidden="true"
						className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-text-on-fill"
						style={{ backgroundColor: userColor(name) }}
					>
						{initials(name)}
					</span>
					<span className="truncate text-xs font-medium">{label}</span>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				side="top"
				align="start"
				sideOffset={8}
				className="w-64 p-3 text-[13px] leading-5"
				aria-label={label}
			>
				{translate(locale, "sharedNotes.visitor.hint")}
			</PopoverContent>
		</Popover>
	);
}
