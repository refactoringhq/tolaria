import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { openPage } from "../../lib/account/accountPages";
import { type AppLocale, translate } from "../../lib/i18n";
import { trackVisitorLeft } from "../../lib/sharing/sharingAnalytics";

interface VisitorButtonsProps {
	/** In a phone's top bar, where a finger has to meet them. */
	inBar?: boolean;
	locale: AppLocale;
}

/** The two ways on for someone who opened a public link: into their own account, or to a new one. */
export function VisitorButtons({ inBar = false, locale }: VisitorButtonsProps) {
	const size = cn(
		"!min-h-0 !rounded-md !px-2.5 text-[13px]",
		inBar ? "!h-8" : "!h-7",
	);
	const leave = (page: "/login" | "/signup") => () => {
		trackVisitorLeft(page === "/login" ? "log_in" : "try");
		openPage(page);
	};
	return (
		<div className="flex shrink-0 items-center gap-1.5 pr-1">
			<Button
				type="button"
				variant="ghost"
				size="sm"
				className={cn(size, "hover:!bg-accent")}
				onClick={leave("/login")}
			>
				{translate(locale, "accountMenu.logIn")}
			</Button>
			<Button
				type="button"
				size="sm"
				className={cn(size, "hover:!bg-primary-hover")}
				onClick={leave("/signup")}
			>
				{translate(locale, "sharedNotes.tryTolaria")}
			</Button>
		</div>
	);
}
