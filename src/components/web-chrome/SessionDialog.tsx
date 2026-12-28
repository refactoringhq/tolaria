import { ArrowSquareOut } from "@phosphor-icons/react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { LOG_IN_AGAIN } from "../../lib/account/accountPages";
import { type AppLocale, createTranslator } from "../../lib/i18n";

/**
 * The dialog comes up while somebody types. It takes the focus itself instead of one of its
 * buttons, so the next key doesn't press one, and gives it back to where they were typing.
 */
function useInterruptedTyping() {
	const dialog = useRef<HTMLDivElement>(null);
	const typing = useRef<HTMLElement | null>(null);
	return {
		ref: dialog,
		onOpenAutoFocus: (event: Event) => {
			event.preventDefault();
			// The focused element itself: `closest` only knows its type.
			typing.current =
				document.activeElement?.closest<HTMLElement>("*") ?? null;
			dialog.current?.focus();
		},
		onCloseAutoFocus: (event: Event) => {
			event.preventDefault();
			typing.current?.focus();
		},
	};
}

interface SessionDialogProps {
	open: boolean;
	onLater: () => void;
	locale: AppLocale;
}

/** The session ended under somebody who works in the page: what that means for their changes. */
export function SessionDialog({ open, onLater, locale }: SessionDialogProps) {
	const t = createTranslator(locale);
	return (
		<Dialog open={open} onOpenChange={(next) => !next && onLater()}>
			<DialogContent
				{...useInterruptedTyping()}
				showCloseButton={false}
				className="outline-none sm:max-w-sm"
				data-testid="session-dialog"
			>
				<DialogHeader>
					<DialogTitle>{t("session.over.title")}</DialogTitle>
					<DialogDescription>{t("session.over.text")}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button type="button" variant="outline" onClick={onLater}>
						{t("session.over.later")}
					</Button>
					<Button asChild>
						<a href={LOG_IN_AGAIN} target="_blank" rel="noopener">
							{t("session.over.logIn")}
							<ArrowSquareOut size={16} />
						</a>
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
