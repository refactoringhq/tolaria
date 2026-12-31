import { type AppLocale, translate } from "../../lib/i18n";
import { dayText, joinSentences, moneyText } from "../../lib/localeFormats";
import type { SeatQuote } from "../../lib/sharing/invitationRecords";

/** When the new seats are paid: with the first bill after the trial, or as people accept. */
function chargeText(
	{ seats, paidSeats, amountDue, currency, trialEnd }: SeatQuote,
	locale: AppLocale,
): string {
	if (trialEnd !== null) {
		return translate(locale, "sharing.seat.trial", {
			date: dayText(trialEnd, locale),
		});
	}
	const key =
		seats - paidSeats === 1 ? "sharing.seat.due" : "sharing.seat.dueTogether";
	return translate(locale, key, {
		amount: moneyText({ amount: amountDue, currency }, locale),
	});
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
		amount: moneyText({ amount, currency }, locale),
	});
	const values = {
		name,
		added: String(added),
		from: String(paidSeats),
		to: String(seats),
		price,
		current: moneyText({ amount: currentAmount, currency }, locale),
	};
	const text = translate(
		locale,
		added === 1 ? "sharing.seat.one" : "sharing.seat.several",
		values,
	);
	return joinSentences([text, chargeText(quote, locale)], locale);
}
