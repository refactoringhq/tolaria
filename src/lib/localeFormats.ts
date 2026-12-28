import type { Charge } from "./account/accountTypes";
import { type AppLocale, getLocaleDateLocale } from "./i18n";

/** An amount as people read it: "$288", "$7.40". */
export function moneyText(
	{ amount, currency }: Charge,
	locale: AppLocale,
): string {
	const style = { style: "currency", currency } as const;
	const language = getLocaleDateLocale(locale);
	const digits =
		new Intl.NumberFormat(language, style).resolvedOptions()
			.maximumFractionDigits ?? 2;
	const value = amount / 10 ** digits;
	const minimumFractionDigits = Number.isInteger(value) ? 0 : digits;
	return new Intl.NumberFormat(language, {
		...style,
		minimumFractionDigits,
	}).format(value);
}

/** A day of the coming months as people read it: "January 9". */
export function dayText(time: number, locale: AppLocale): string {
	const format = new Intl.DateTimeFormat(getLocaleDateLocale(locale), {
		day: "numeric",
		month: "long",
	});
	return format.format(time);
}

/** Kept, because a long list needs them for every row and making one takes much longer than using it. */
const daysOfThisYear = new Map<AppLocale, Intl.DateTimeFormat>();
const daysOfOtherYears = new Map<AppLocale, Intl.DateTimeFormat>();

function pastDayFormat(
	locale: AppLocale,
	sameYear: boolean,
): Intl.DateTimeFormat {
	const formats = sameYear ? daysOfThisYear : daysOfOtherYears;
	const known = formats.get(locale);
	if (known) return known;
	const format = new Intl.DateTimeFormat(getLocaleDateLocale(locale), {
		day: "numeric",
		month: "long",
		year: sameYear ? undefined : "numeric",
	});
	formats.set(locale, format);
	return format;
}

/** A day that has passed, "December 26", with its year once that is another one than `now`'s. */
export function pastDayText(
	time: Date,
	{ now, locale }: { now: Date; locale: AppLocale },
): string {
	const sameYear = time.getFullYear() === now.getFullYear();
	return pastDayFormat(locale, sameYear).format(time);
}

/** Languages that put no space between two sentences. */
const UNSPACED = new Set<AppLocale>(["ja-JP", "zh-CN", "zh-TW"]);

/** Sentences that were translated one by one, as one text; what isn't known is left out. */
export function joinSentences(
	sentences: readonly (string | null)[],
	locale: AppLocale,
): string {
	return sentences
		.filter((sentence) => sentence !== null)
		.join(UNSPACED.has(locale) ? "" : " ");
}
