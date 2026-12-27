import { type AppLocale, getLocaleDateLocale, translate } from "../../lib/i18n";
import type { AccessKind } from "../../lib/sharing/guestSeats";
import type { ShareInvitation } from "../../lib/sharing/invitationRecords";
import { noteName } from "./shareView";

/** What the rows of the Share dialog say about people (TOL-237, TOL-638). */

const DAY_MS = 24 * 60 * 60 * 1000;

/** What someone was given: a share or an invitation. */
interface Given {
	scope: string;
	title?: string | null;
}

/** Member or guest. The whole vault's list also names a guest's note; a note a member has on top of the vault is always named. */
export function kindText(
	{ scope, title }: Given,
	{ kind, inVault }: { kind: AccessKind; inVault: boolean },
	locale: AppLocale,
): string {
	const note = title || noteName(scope);
	if (kind === "member") {
		const member = translate(locale, "sharing.people.member");
		return scope === "*" ? member : `${member} · ${note}`;
	}
	return inVault
		? translate(locale, "sharing.people.guestOn", { note })
		: translate(locale, "sharing.people.guest");
}

/** The invited person as the owner named them. */
export function invitedName({ email, github }: ShareInvitation): string {
	return email ?? `@${github}`;
}

export function isExpired(
	{ expiresAt }: ShareInvitation,
	now: number,
): boolean {
	return expiresAt <= now;
}

/** "today", "yesterday" or "3 days ago", by the calendar. */
function dayOf(time: number, now: number, locale: AppLocale): string {
	const midnight = (moment: number) => new Date(moment).setHours(0, 0, 0, 0);
	const days = Math.max(
		0,
		Math.round((midnight(now) - midnight(time)) / DAY_MS),
	);
	return new Intl.RelativeTimeFormat(getLocaleDateLocale(locale), {
		numeric: "auto",
	}).format(0 - days, "day");
}

/** When the person was invited, or that they took too long. Some languages put the day first, hence the capital. */
export function invitedText(
	invitation: ShareInvitation,
	now: number,
	locale: AppLocale,
): string {
	if (isExpired(invitation, now))
		return translate(locale, "sharing.invitation.expired");
	const text = translate(locale, "sharing.invitation.invited", {
		when: dayOf(invitation.sentAt, now, locale),
	});
	return `${text.charAt(0).toLocaleUpperCase(getLocaleDateLocale(locale))}${text.slice(1)}`;
}
