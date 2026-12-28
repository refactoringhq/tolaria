import type { EndedVault } from "../../hooks/useCurrentVault";
import { shownName } from "../../lib/account/accountNames";
import type { AccountBilling, OwnVault } from "../../lib/account/accountTypes";
import {
	type AppLocale,
	createTranslator,
	type TranslationKey,
	translate,
} from "../../lib/i18n";
import { dayText, joinSentences, moneyText } from "../../lib/localeFormats";
import { planName } from "./billingDetail";

/** The own vault with the plan it depends on. */
export interface OwnPlan {
	vault: OwnVault;
	billing: AccountBilling;
}

/** A sentence about a day; null while the day isn't known. */
function onDay(
	key: TranslationKey,
	day: number | null,
	locale: AppLocale,
): string | null {
	return day === null
		? null
		: translate(locale, key, { date: dayText(day, locale) });
}

function trialEnds(daysLeft: number, locale: AppLocale): string {
	const t = createTranslator(locale);
	if (daysLeft === 0) return t("subscription.trial.today");
	if (daysLeft === 1) return t("subscription.trial.tomorrow");
	return t("subscription.trial.days", { count: String(daysLeft) });
}

function chargeKey({ interval, seats }: AccountBilling): TranslationKey {
	if (interval === "year")
		return seats > 1
			? "subscription.trial.yearSeats"
			: "subscription.trial.year";
	return seats > 1
		? "subscription.trial.monthSeats"
		: "subscription.trial.month";
}

/** What the end of the trial brings: a payment, or a vault that can only be read. */
function afterTrial(billing: AccountBilling, locale: AppLocale): string | null {
	const { cancelAtPeriodEnd, nextCharge, seats, trialEnd } = billing;
	if (cancelAtPeriodEnd)
		return translate(locale, "subscription.trial.canceled");
	if (trialEnd === null || !nextCharge)
		return onDay("subscription.trial.undecided", trialEnd, locale);
	return translate(locale, chargeKey(billing), {
		date: dayText(trialEnd, locale),
		amount: moneyText(nextCharge, locale),
		plan: planName(billing),
		seats: String(seats),
	});
}

export function trialText(
	billing: AccountBilling,
	daysLeft: number,
	locale: AppLocale,
): string {
	return joinSentences(
		[trialEnds(daysLeft, locale), afterTrial(billing, locale)],
		locale,
	);
}

export function failedText(billing: AccountBilling, locale: AppLocale): string {
	return joinSentences(
		[
			translate(locale, "subscription.failed.title"),
			onDay("subscription.failed.retry", billing.nextPaymentAttempt, locale),
			translate(locale, "subscription.failed.outlook"),
		],
		locale,
	);
}

/** To the owner: since when their vault can only be read, and what happens to it. */
export function endedText(
	{ vault, billing }: OwnPlan,
	locale: AppLocale,
): string {
	const { deleteAfter, endedAt } = billing;
	const ended =
		endedAt === null
			? translate(locale, "subscription.ended.undated", { vault: vault.name })
			: translate(locale, "subscription.ended.since", {
					vault: vault.name,
					date: dayText(endedAt, locale),
				});
	const outcome =
		vault.kind === "github"
			? "subscription.ended.leaves"
			: "subscription.ended.deleted";
	return joinSentences([ended, onDay(outcome, deleteAfter, locale)], locale);
}

/** To everybody the vault is shared with: who can change that, and how long they can read. */
export function memberText(
	{ name, owner, readOnly }: EndedVault,
	locale: AppLocale,
): string {
	const t = createTranslator(locale);
	return joinSentences(
		[
			t("subscription.member.ended", { vault: name }),
			owner && t("subscription.member.renew", { name: shownName(owner) }),
			onDay("subscription.member.until", readOnly.until, locale),
		],
		locale,
	);
}
