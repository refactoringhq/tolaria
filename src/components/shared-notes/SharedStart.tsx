import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useAccount } from "../../hooks/useAccount";
import { openPage } from "../../lib/account/accountPages";
import {
	type AppLocale,
	resolveEffectiveLocale,
	translate,
} from "../../lib/i18n";
import { StartupShellFallback } from "../StartupShellFallback";
import { openSharedStart, type SharedStartState } from "./sharedStartPlan";
import { TolariaBrand } from "./TolariaBrand";

/** The way on for someone with nothing shared: their own vault, or creating one. */
function OwnVaultButton({ locale }: { locale: AppLocale }) {
	const { account } = useAccount();
	return account?.vault ? (
		<Button type="button" onClick={() => openPage("/")}>
			{translate(locale, "sharing.sharedWithMe.myVault")}
		</Button>
	) : (
		<Button type="button" onClick={() => openPage("/onboarding")}>
			{translate(locale, "sharedNotes.ownVault.create")}
		</Button>
	);
}

/**
 * `/shared`, where people without a vault of their own arrive (TOL-637). It only stays on screen
 * when there is nothing to open; otherwise the note opens at its own address.
 */
export function SharedStart() {
	const locale = resolveEffectiveLocale(null);
	const [state, setState] = useState<SharedStartState>("leaving");
	const start = useCallback(() => {
		void openSharedStart().then(setState);
	}, []);
	useEffect(start, [start]);
	if (state === "leaving") return <StartupShellFallback />;
	const failed = state === "failed";
	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-[var(--sidebar)] p-6 text-foreground">
			<TolariaBrand />
			<div
				className="flex w-full max-w-sm flex-col items-center gap-4 rounded-lg border border-border bg-card p-6 text-center"
				data-testid="shared-start"
			>
				<div className="space-y-1.5">
					<h1 className="m-0 text-base font-semibold">
						{translate(locale, "sharing.sharedWithMe.title")}
					</h1>
					<p className="m-0 text-sm text-muted-foreground">
						{translate(
							locale,
							failed ? "sharedNotes.failed" : "sharing.sharedWithMe.empty",
						)}
					</p>
				</div>
				{failed ? (
					<Button type="button" variant="outline" onClick={start}>
						{translate(locale, "sharedNotes.tryAgain")}
					</Button>
				) : (
					<OwnVaultButton locale={locale} />
				)}
			</div>
		</main>
	);
}
