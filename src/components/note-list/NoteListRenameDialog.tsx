import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { type AppLocale, translate } from "../../lib/i18n";
import { trackEvent } from "../../lib/telemetry";
import type { VaultEntry } from "../../types";

function renameDialogInitialFilenameStem(entry: VaultEntry): string {
	return entry.filename.replace(/\.md$/i, "").trim();
}

function normalizeRenameFilenameStem(value: string): string {
	return value.trim().replace(/\.md$/i, "").trim();
}

function renameDialogTargetFilenameStem(
	draftFilenameStem: string,
	initialFilenameStem: string,
): string | null {
	const nextFilenameStem = normalizeRenameFilenameStem(draftFilenameStem);
	if (!nextFilenameStem || nextFilenameStem === initialFilenameStem)
		return null;
	return nextFilenameStem;
}

function NoteListRenameForm({
	entry,
	locale,
	onClose,
	onRename,
}: {
	entry: VaultEntry;
	locale: AppLocale;
	onClose: () => void;
	onRename: (newFilenameStem: string) => void;
}) {
	const inputId = useId();
	const inputRef = useRef<HTMLInputElement>(null);
	const initialFilenameStem = renameDialogInitialFilenameStem(entry);
	const [draftFilenameStem, setDraftFilenameStem] =
		useState(initialFilenameStem);

	useEffect(() => {
		const focusTimer = window.setTimeout(() => {
			inputRef.current?.focus();
			inputRef.current?.select();
		}, 50);

		return () => {
			window.clearTimeout(focusTimer);
		};
	}, []);

	const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const nextFilenameStem = renameDialogTargetFilenameStem(
			draftFilenameStem,
			initialFilenameStem,
		);
		if (!nextFilenameStem) {
			onClose();
			return;
		}

		trackEvent("note_item_context_menu_rename_filename_submitted");
		onRename(nextFilenameStem);
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			<div className="space-y-1.5">
				<label
					htmlFor={inputId}
					className="text-xs font-medium text-muted-foreground"
				>
					{translate(locale, "noteList.rename.nameLabel")}
				</label>
				<Input
					id={inputId}
					ref={inputRef}
					value={draftFilenameStem}
					onChange={(event) => {
						setDraftFilenameStem(event.target.value);
					}}
					data-testid="note-list-rename-input"
				/>
			</div>
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onClose}>
					{translate(locale, "noteList.rename.cancel")}
				</Button>
				<Button
					type="submit"
					disabled={
						!renameDialogTargetFilenameStem(
							draftFilenameStem,
							initialFilenameStem,
						)
					}
				>
					{translate(locale, "noteList.rename.confirm")}
				</Button>
			</DialogFooter>
		</form>
	);
}

export function NoteListRenameDialog({
	entry,
	locale,
	onClose,
	onRename,
}: {
	entry: VaultEntry | null;
	locale: AppLocale;
	onClose: () => void;
	onRename: (newFilenameStem: string) => void;
}) {
	return (
		<Dialog
			open={Boolean(entry)}
			onOpenChange={(isOpen) => {
				if (!isOpen) onClose();
			}}
		>
			<DialogContent
				showCloseButton={false}
				className="sm:max-w-[420px]"
				data-testid="note-list-rename-dialog"
			>
				<DialogHeader>
					<DialogTitle>
						{translate(locale, "noteList.rename.title")}
					</DialogTitle>
					<DialogDescription className="sr-only">
						{translate(locale, "noteList.rename.description")}
					</DialogDescription>
				</DialogHeader>
				{entry && (
					<NoteListRenameForm
						key={entry.path}
						entry={entry}
						locale={locale}
						onClose={onClose}
						onRename={onRename}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
