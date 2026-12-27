import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { type AppLocale, createTranslator } from "../../lib/i18n";
import type { LogOutQuestion } from "./useLogOut";

interface LogOutDialogProps {
	question: LogOutQuestion;
	open: boolean;
	busy: boolean;
	onConfirm: () => void;
	onCancel: () => void;
	locale: AppLocale;
}

function wordsFor(question: LogOutQuestion, locale: AppLocale) {
	const t = createTranslator(locale);
	if (question.kind === "unreachable")
		return {
			title: t("logOut.failedTitle"),
			text: t("logOut.failedText"),
			confirm: t("logOut.tryAgain"),
		};
	const { count } = question;
	return {
		title: t("logOut.unsentTitle"),
		text:
			count === 1
				? t("logOut.unsentOne")
				: t("logOut.unsentMany", { count: String(count) }),
		confirm: t("logOut.anyway"),
	};
}

/** Before changes are lost by logging out, and when the server couldn't be told about it. */
export function LogOutDialog({
	question,
	open,
	busy,
	onConfirm,
	onCancel,
	locale,
}: LogOutDialogProps) {
	const { title, text, confirm } = wordsFor(question, locale);
	return (
		<Dialog open={open} onOpenChange={(next) => !next && onCancel()}>
			<DialogContent
				showCloseButton={false}
				className="sm:max-w-[420px]"
				data-testid="log-out-dialog"
			>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>{text}</DialogDescription>
				</DialogHeader>
				<DialogFooter>
					<Button type="button" variant="outline" onClick={onCancel}>
						{createTranslator(locale)("common.cancel")}
					</Button>
					<Button
						type="button"
						variant={question.kind === "unsent" ? "destructive" : "default"}
						disabled={busy}
						onClick={onConfirm}
						data-testid="log-out-confirm"
					>
						{confirm}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
