import { type FormEvent, useId, useState } from "react";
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
import { trackVaultRenamed } from "../../lib/account/accountAnalytics";
import { AccountError, renameVault } from "../../lib/account/accountApi";
import { refreshAccount, renameOwnVault } from "../../lib/account/accountStore";
import type { OwnVault } from "../../lib/account/accountTypes";
import {
	type AppLocale,
	createTranslator,
	type TranslationKey,
} from "../../lib/i18n";

/** The longest name the front takes. */
const MAX_NAME_LENGTH = 80;

interface RenameVaultFormProps {
	vault: Pick<OwnVault, "id" | "name">;
	onClose: () => void;
	locale: AppLocale;
}

function problemOf(error: unknown): TranslationKey {
	const code = error instanceof AccountError ? error.code : null;
	if (code === "invalid_request") return "renameVault.invalid";
	if (code !== "logged_out") return "renameVault.failed";
	// The rest of the page hears of it, too.
	void refreshAccount();
	return "renameVault.loggedOut";
}

/** The name being typed, and saving it. */
function useVaultName({ id, name }: RenameVaultFormProps["vault"]) {
	const [typed, setTyped] = useState(name);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<TranslationKey | null>(null);
	/** Whether the vault has the typed name now. */
	const save = async (): Promise<boolean> => {
		const next = typed.trim();
		if (next === name) return true;
		setBusy(true);
		try {
			renameOwnVault(await renameVault({ id, name: next }));
			trackVaultRenamed();
			return true;
		} catch (error) {
			setProblem(problemOf(error));
			setBusy(false);
			return false;
		}
	};
	return { typed, setTyped, busy, problem, save };
}

function RenameVaultForm({ vault, onClose, locale }: RenameVaultFormProps) {
	const { typed, setTyped, busy, problem, save } = useVaultName(vault);
	const nameId = useId();
	const problemId = useId();
	const t = createTranslator(locale);
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (await save()) onClose();
	};
	return (
		<form onSubmit={submit} className="space-y-4">
			<div className="space-y-1.5">
				<label
					htmlFor={nameId}
					className="text-xs font-medium text-muted-foreground"
				>
					{t("renameVault.name")}
				</label>
				<Input
					id={nameId}
					autoFocus
					autoComplete="off"
					maxLength={MAX_NAME_LENGTH}
					value={typed}
					onChange={(event) => setTyped(event.target.value)}
					onFocus={(event) => event.currentTarget.select()}
					aria-invalid={problem !== null}
					aria-describedby={problem ? problemId : undefined}
					data-testid="rename-vault-name"
				/>
				{problem && (
					<p
						id={problemId}
						role="alert"
						className="m-0 text-xs text-[var(--accent-red)]"
					>
						{t(problem)}
					</p>
				)}
			</div>
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onClose}>
					{t("common.cancel")}
				</Button>
				<Button
					type="submit"
					disabled={busy || !typed.trim()}
					data-testid="rename-vault-submit"
				>
					{t("renameVault.submit")}
				</Button>
			</DialogFooter>
		</form>
	);
}

interface RenameVaultDialogProps extends RenameVaultFormProps {
	open: boolean;
}

/** Gives the own vault another name, for everyone who can open it. */
export function RenameVaultDialog({ open, ...form }: RenameVaultDialogProps) {
	const t = createTranslator(form.locale);
	return (
		<Dialog open={open} onOpenChange={(next) => !next && form.onClose()}>
			<DialogContent
				showCloseButton={false}
				className="sm:max-w-[380px]"
				data-testid="rename-vault-dialog"
			>
				<DialogHeader>
					<DialogTitle>{t("renameVault.title")}</DialogTitle>
					<DialogDescription>{t("renameVault.description")}</DialogDescription>
				</DialogHeader>
				<RenameVaultForm {...form} />
			</DialogContent>
		</Dialog>
	);
}
