import { Warning } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useRejectedOfflineEdits } from "../../hooks/useWebOffline";
import { fileNameOf } from "../../lib/conflictCopyPaths";
import { type AppLocale, translate } from "../../lib/i18n";
import {
	dismissRejectedOfflineEdit,
	type OfflineEdit,
} from "../../lib/offline/offlineEdits";
import { trackEvent } from "../../lib/telemetry";
import { Button } from "../ui/button";

/**
 * An offline edit the server refused for good (TOL-422), for example after the user lost
 * write access: its text is only on this device, so the notice offers to copy it before it
 * is let go.
 */

function useCopyEdit(edit: OfflineEdit | undefined) {
	const [copiedId, setCopiedId] = useState<string | null>(null);
	useEffect(() => {
		if (edit) trackEvent("web_offline_edit_rejected_shown");
	}, [edit]);
	const copy = async () => {
		if (!edit) return;
		await navigator.clipboard.writeText(edit.content);
		setCopiedId(edit.rejectedId ?? null);
		trackEvent("web_offline_edit_rejected_copied");
	};
	return {
		copied: edit?.rejectedId !== undefined && copiedId === edit.rejectedId,
		copy,
	};
}

export function RejectedOfflineEditNotice({ locale }: { locale: AppLocale }) {
	const [edit] = useRejectedOfflineEdits();
	const { copied, copy } = useCopyEdit(edit);
	if (!edit) return null;
	return (
		<div
			className={cn(
				"fixed bottom-32 left-1/2 z-[1095] flex max-w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-2 rounded-lg",
				"border border-[var(--border)] bg-[var(--bg-dialog)] px-4 py-3 text-[13px] text-foreground",
				"shadow-[0_4px_16px_var(--shadow-dialog)] animate-in slide-in-from-bottom-2 fade-in duration-200",
			)}
			role="alert"
			data-testid="rejected-offline-edit-notice"
		>
			<Warning
				size={16}
				className="mt-0.5 shrink-0 text-[var(--accent-orange)]"
			/>
			<div className="flex min-w-0 flex-col gap-0.5">
				<span className="font-medium">
					{translate(locale, "offline.rejected.title")}
				</span>
				<span className="text-muted-foreground">
					{translate(locale, "offline.rejected.message", {
						file: fileNameOf(edit.path),
					})}
				</span>
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="ml-2 shrink-0"
				onClick={() => void copy()}
				data-testid="rejected-offline-edit-copy"
			>
				{translate(
					locale,
					copied ? "offline.rejected.copied" : "offline.rejected.copy",
				)}
			</Button>
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="shrink-0"
				onClick={() => void dismissRejectedOfflineEdit(edit.rejectedId ?? "")}
				data-testid="rejected-offline-edit-dismiss"
			>
				{translate(locale, "collab.conflictNotice.close")}
			</Button>
		</div>
	);
}
