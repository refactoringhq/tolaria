import type { AppLocale } from "../lib/i18n";
import { translate } from "../lib/i18n";
import type { NotePdfPaperSize } from "../utils/notePdfExport";
import { Button } from "./ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "./ui/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./ui/select";

interface PdfPaperSizeDialogProps {
	locale: AppLocale;
	onCancel: () => void;
	onConfirm: () => void;
	onPaperSizeChange: (paperSize: NotePdfPaperSize) => void;
	open: boolean;
	paperSize: NotePdfPaperSize;
}

export function PdfPaperSizeDialog({
	locale,
	onCancel,
	onConfirm,
	onPaperSizeChange,
	open,
	paperSize,
}: PdfPaperSizeDialogProps) {
	const t = (
		key:
			| "editor.exportPdf.paperSize"
			| "editor.exportPdf.paperSizeDescription"
			| "editor.exportPdf.export"
			| "editor.exportPdf.a4"
			| "editor.exportPdf.letter",
	) => translate(locale, key);

	return (
		<Dialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) onCancel();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("editor.exportPdf.paperSize")}</DialogTitle>
					<DialogDescription>
						{t("editor.exportPdf.paperSizeDescription")}
					</DialogDescription>
				</DialogHeader>
				<Select
					value={paperSize}
					onValueChange={(value) =>
						onPaperSizeChange(value as NotePdfPaperSize)
					}
				>
					<SelectTrigger
						aria-label={t("editor.exportPdf.paperSize")}
						data-testid="pdf-paper-size"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="A4">{t("editor.exportPdf.a4")}</SelectItem>
						<SelectItem value="Letter">
							{t("editor.exportPdf.letter")}
						</SelectItem>
					</SelectContent>
				</Select>
				<DialogFooter>
					<Button type="button" variant="outline" onClick={onCancel}>
						{translate(locale, "common.cancel")}
					</Button>
					<Button type="button" onClick={onConfirm}>
						{t("editor.exportPdf.export")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
