import { type AppLocale, getLocaleDateLocale, translate } from "../../lib/i18n";
import type { SeatQuote } from "../../lib/sharing/invitationRecords";

/** An amount in the currency's smallest unit as people read it: "$288", "$7.40". */
function money(amount: number, currency: string, locale: AppLocale): string {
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

/** When the new seats are paid: with the first bill after the trial, or as people accept. */
function chargeText(
	{ seats, paidSeats, amountDue, currency, trialEnd }: SeatQuote,
	locale: AppLocale,
): string {
	if (trialEnd !== null) {
		const day = new Intl.DateTimeFormat(getLocaleDateLocale(locale), {
			day: "numeric",
			month: "long",
		});
		return translate(locale, "sharing.seat.trial", {
			date: day.format(trialEnd),
		});
	}
	const key =
		seats - paidSeats === 1 ? "sharing.seat.due" : "sharing.seat.dueTogether";
	return translate(locale, key, { amount: money(amountDue, currency, locale) });
}

/** What the owner agrees to: who becomes a member, the seats and their price, and when it is charged (TOL-638). */
export function seatText(
	name: string,
	quote: SeatQuote,
	locale: AppLocale,
): string {
	const { seats, paidSeats, amount, currentAmount, currency, interval } = quote;
	const added = seats - paidSeats;
	const per =
		interval === "year" ? "sharing.seat.perYear" : "sharing.seat.perMonth";
	const price = translate(locale, per, {
		amount: money(amount, currency, locale),
	});
	const values = {
		name,
		added: String(added),
		from: String(paidSeats),
		to: String(seats),
		price,
		current: money(currentAmount, currency, locale),
	};
	const text = translate(
		locale,
		added === 1 ? "sharing.seat.one" : "sharing.seat.several",
		values,
	);
	return `${text} ${chargeText(quote, locale)}`;
}
