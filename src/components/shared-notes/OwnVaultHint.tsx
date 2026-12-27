import { Button } from "@/components/ui/button";
import { openPage } from "../../lib/account/accountPages";
import { type AppLocale, translate } from "../../lib/i18n";

/** Below what others shared: the way to notes of one's own, for people without a vault. */
export function OwnVaultHint({ locale }: { locale: AppLocale }) {
	return (
		<div
			className="mx-3 mt-3 mb-14 flex shrink-0 flex-col items-start gap-2.5 rounded-md border border-border bg-[var(--sidebar)] p-3"
			data-testid="own-vault-hint"
		>
			<div className="space-y-1">
				<p className="m-0 text-[13px] font-medium text-foreground">
					{translate(locale, "sharedNotes.ownVault.title")}
				</p>
				<p className="m-0 text-xs leading-normal text-muted-foreground">
					{translate(locale, "sharedNotes.ownVault.hint")}
				</p>
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => openPage("/onboarding")}
			>
				{translate(locale, "sharedNotes.ownVault.create")}
			</Button>
		</div>
	);
}
