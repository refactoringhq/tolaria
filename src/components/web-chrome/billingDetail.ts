import type { AccountBilling } from "../../lib/account/accountTypes";
import {
	type AppLocale,
	getLocaleDateLocale,
	type TranslationKey,
	translate,
} from "../../lib/i18n";

/** Names of the plans, the same in every language. */
const PLAN_NAMES = new Map([
	["cloud", "Cloud"],
	["pro", "Pro"],
]);

export function planName({ plan }: AccountBilling): string {
	return PLAN_NAMES.get(plan) ?? plan;
}

function onDay(
	key: TranslationKey,
	day: number | null,
	locale: AppLocale,
): string | null {
	if (day === null) return null;
	const format = new Intl.DateTimeFormat(getLocaleDateLocale(locale), {
		day: "numeric",
		month: "short",
	});
	return translate(locale, key, { date: format.format(day) });
}

/** The state of the plan in two or three words, next to "Billing" in the account menu. */
export function billingDetail(
	billing: AccountBilling,
	locale: AppLocale,
): string | null {
	switch (billing.status) {
		case "trialing":
			return onDay("accountMenu.trialEnds", billing.trialEnd, locale);
		case "past_due":
			return translate(locale, "accountMenu.paymentFailed");
		case "ended":
			return onDay("accountMenu.ended", billing.endedAt, locale);
		case "active":
			return planName(billing);
	}
}
