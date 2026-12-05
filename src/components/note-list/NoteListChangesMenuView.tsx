import type { RefObject } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { type AppLocale, translate } from "../../lib/i18n";
import { ContextMenu, ContextMenuItem } from "../ContextMenu";
import { getContextMenuPositionStyle } from "../contextMenuPosition";
import type {
	ChangeActionTarget,
	ChangesContextMenuState,
} from "./NoteListChangesMenu";

function changeActionLabel(
	locale: AppLocale,
	action: ChangeActionTarget["action"],
): string {
	return translate(
		locale,
		action === "restore"
			? "noteList.changes.restoreNote"
			: "noteList.changes.discardChanges",
	);
}

function changeConfirmLabel(
	locale: AppLocale,
	action: ChangeActionTarget["action"],
): string {
	return translate(
		locale,
		action === "restore"
			? "noteList.changes.restore"
			: "noteList.changes.discard",
	);
}

function changeDialogDescription(
	locale: AppLocale,
	target: ChangeActionTarget,
): string {
	const file =
		target.action === "restore" ? target.entry.filename : target.entry.title;
	const key =
		target.action === "restore"
			? "noteList.changes.restoreDescription"
			: "noteList.changes.discardDescription";
	return translate(locale, key, {
		file: file ?? translate(locale, "noteList.changes.thisFile"),
	});
}

export function ChangesContextMenuNode({
	ctxMenu,
	ctxMenuRef,
	actionTarget,
	locale,
	onSelect,
}: {
	ctxMenu: ChangesContextMenuState | null;
	ctxMenuRef: RefObject<HTMLDivElement | null>;
	actionTarget: ChangeActionTarget | null;
	locale: AppLocale;
	onSelect: () => void;
}) {
	if (!ctxMenu) return null;

	return (
		<ContextMenu
			innerRef={ctxMenuRef}
			style={getContextMenuPositionStyle(ctxMenu)}
			dataTestId="changes-context-menu"
		>
			<ContextMenuItem
				destructive
				onClick={onSelect}
				testId={
					actionTarget?.action === "restore"
						? "restore-note-button"
						: "discard-changes-button"
				}
			>
				{changeActionLabel(locale, actionTarget?.action ?? "discard")}
			</ContextMenuItem>
		</ContextMenu>
	);
}

export function ChangeConfirmDialog({
	actionTarget,
	locale,
	onCancel,
	onConfirm,
}: {
	actionTarget: ChangeActionTarget | null;
	locale: AppLocale;
	onCancel: () => void;
	onConfirm: () => void;
}) {
	return (
		<Dialog
			open={!!actionTarget}
			onOpenChange={(open) => {
				if (!open) onCancel();
			}}
		>
			<DialogContent
				showCloseButton={false}
				data-testid={
					actionTarget?.action === "restore"
						? "restore-confirm-dialog"
						: "discard-confirm-dialog"
				}
			>
				{actionTarget && (
					<>
						<DialogHeader>
							<DialogTitle>
								{changeActionLabel(locale, actionTarget.action)}
							</DialogTitle>
							<DialogDescription>
								{changeDialogDescription(locale, actionTarget)}
							</DialogDescription>
						</DialogHeader>
						<DialogFooter>
							<Button variant="outline" onClick={onCancel}>
								{translate(locale, "noteList.changes.cancel")}
							</Button>
							<Button
								variant={
									actionTarget.action === "restore" ? "default" : "destructive"
								}
								onClick={onConfirm}
								data-testid={
									actionTarget.action === "restore"
										? "restore-confirm-button"
										: "discard-confirm-button"
								}
							>
								{changeConfirmLabel(locale, actionTarget.action)}
							</Button>
						</DialogFooter>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
