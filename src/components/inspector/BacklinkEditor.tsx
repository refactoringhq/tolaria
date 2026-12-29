import { useEffect, useState } from "react";
import { APP_COMMAND_IDS } from "../../hooks/appCommandCatalog";
import { useScopedCommand } from "../../hooks/appCommandDispatcher";
import type { createTranslator } from "../../lib/i18n";
import { trackEvent } from "../../lib/telemetry";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";

interface Props {
	title: string;
	body: string;
	t: ReturnType<typeof createTranslator>;
	close: () => void;
	save: (body: string) => Promise<void>;
}

export function BacklinkEditor({ title, body, t, close, save }: Props) {
	const [draft, setDraft] = useState(body);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	useEffect(() => {
		trackEvent("backlink_preview_edit_started");
	}, []);
	useScopedCommand(APP_COMMAND_IDS.fileSave, submit);
	useScopedCommand(APP_COMMAND_IDS.noteToggleOrganized, () => {});
	async function submit() {
		if (busy) return;
		setBusy(true);
		try {
			await save(draft);
			close();
		} catch (reason) {
			setError(t("save.error.failed", { error: String(reason) }));
			setBusy(false);
		}
	}
	return (
		<Dialog
			open
			modal={false}
			onOpenChange={(open) => {
				if (!open && !busy) close();
			}}
		>
			<div
				aria-hidden="true"
				className="fixed inset-0 z-50 bg-[var(--surface-overlay)]"
			/>
			<DialogContent
				showCloseButton={false}
				aria-describedby={undefined}
				onInteractOutside={(event) => event.preventDefault()}
			>
				<DialogTitle>{title}</DialogTitle>
				<textarea
					aria-label={title}
					className="h-[40vh] resize-none rounded-md border bg-background p-3 text-sm leading-relaxed"
					value={draft}
					disabled={busy}
					onChange={(event) => setDraft(event.target.value)}
				/>
				{error && (
					<p role="alert" className="text-sm text-destructive">
						{error}
					</p>
				)}
				<div className="flex justify-end gap-2">
					<Button variant="ghost" disabled={busy} onClick={close}>
						{t("common.cancel")}
					</Button>
					<Button disabled={busy} onClick={() => void submit()}>
						{t("menu.file.save")}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
