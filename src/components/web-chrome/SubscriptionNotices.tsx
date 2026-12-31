import { Clock, CreditCard, Lock } from "@phosphor-icons/react";
import { type ComponentProps, useEffect, useState } from "react";
import { useAccount } from "../../hooks/useAccount";
import { useEndedVault } from "../../hooks/useCurrentVault";
import { trackSubscriptionNotice } from "../../lib/account/accountAnalytics";
import { refreshAccount } from "../../lib/account/accountStore";
import type { Account } from "../../lib/account/accountTypes";
import { onReturn } from "../../lib/account/freshness";
import { watchSharedVault } from "../../lib/account/sharedVaultWatch";
import {
	closeTrialNotice,
	isTrialNews,
	subscriptionNoticeOf,
	trialNoticeClosedAt,
} from "../../lib/account/subscriptionNotice";
import { refreshVaultDescription } from "../../lib/account/vaultDescription";
import { type AppLocale, translate } from "../../lib/i18n";
import { showsOthersVault } from "../../lib/sharing/sharedVaultLocation";
import {
	endedText,
	failedText,
	memberText,
	type OwnPlan,
	trialText,
} from "./subscriptionText";
import { NoticeAction, NoticeLink, WebNoticeBar } from "./WebNoticeBar";

const BILLING_PAGE = "/billing";
/** Leads on to Stripe, where the card can be changed. */
const STRIPE_PAGE = "/api/billing/portal";

/** Days go by while a tab stays open, so the time is that of the last look at this page. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => onReturn(() => setNow(Date.now())), []);
	return now;
}

type NoticeKind = Parameters<typeof trackSubscriptionNotice>[0]["kind"];

/** People settle it on another page, so this one asks again as soon as they are back. */
function PlanNotice({
	kind,
	...bar
}: ComponentProps<typeof WebNoticeBar> & { kind: NoticeKind }) {
	useEffect(() => trackSubscriptionNotice({ kind }), [kind]);
	useEffect(
		() =>
			onReturn(kind === "member" ? refreshVaultDescription : refreshAccount),
		[kind],
	);
	return <WebNoticeBar {...bar} />;
}

interface OwnNoticeProps {
	plan: OwnPlan;
	locale: AppLocale;
}

function TrialNotice({
	plan: { billing },
	daysLeft,
	now,
	locale,
}: OwnNoticeProps & { daysLeft: number; now: number }) {
	const [closedAt, setClosedAt] = useState(trialNoticeClosedAt);
	if (!isTrialNews(billing.trialEnd ?? now, closedAt, now)) return null;
	const onClose = () => {
		const time = Date.now();
		closeTrialNotice(time);
		setClosedAt(time);
	};
	return (
		<PlanNotice
			kind="trial"
			icon={Clock}
			action={
				<NoticeAction asChild>
					<a href={BILLING_PAGE}>
						{translate(locale, "subscription.trial.manage")}
					</a>
				</NoticeAction>
			}
			close={{ label: translate(locale, "update.dismiss"), onClose }}
		>
			{trialText(billing, daysLeft, locale)}
		</PlanNotice>
	);
}

function FailedNotice({ plan: { billing }, locale }: OwnNoticeProps) {
	return (
		<PlanNotice
			kind="failed"
			tone="warning"
			icon={CreditCard}
			action={
				<form method="post" action={STRIPE_PAGE}>
					<NoticeAction type="submit">
						{translate(locale, "subscription.failed.updateCard")}
					</NoticeAction>
				</form>
			}
		>
			{failedText(billing, locale)}
		</PlanNotice>
	);
}

function EndedNotice({
	plan,
	locale,
	onExport,
}: OwnNoticeProps & { onExport: () => void }) {
	return (
		<PlanNotice
			kind="ended"
			tone="danger"
			icon={Lock}
			action={
				<>
					<NoticeLink onClick={onExport}>
						{translate(locale, "subscription.ended.export")}
					</NoticeLink>
					<NoticeAction asChild>
						<a href={BILLING_PAGE}>
							{translate(locale, "subscription.ended.subscribe")}
						</a>
					</NoticeAction>
				</>
			}
		>
			{endedText(plan, locale)}
		</PlanNotice>
	);
}

/** Only the owner can do something about it, so this one has no buttons and names no price. */
function MemberNotice({ locale }: { locale: AppLocale }) {
	const vault = useEndedVault();
	if (!vault) return null;
	return (
		<PlanNotice kind="member" tone="quiet" icon={Lock}>
			{memberText(vault, locale)}
		</PlanNotice>
	);
}

function planOf({ vault, billing }: Account): OwnPlan | null {
	return vault && billing ? { vault, billing } : null;
}

interface SubscriptionNoticesProps {
	locale: AppLocale;
	onExport: () => void;
}

function OwnNotice({
	plan,
	locale,
	onExport,
}: OwnNoticeProps & SubscriptionNoticesProps) {
	const now = useNow();
	const notice = subscriptionNoticeOf(plan.billing, now);
	switch (notice?.kind) {
		case "trial":
			return (
				<TrialNotice
					plan={plan}
					daysLeft={notice.daysLeft}
					now={now}
					locale={locale}
				/>
			);
		case "failed":
			return <FailedNotice plan={plan} locale={locale} />;
		case "ended":
			return <EndedNotice plan={plan} locale={locale} onExport={onExport} />;
		default:
			return null;
	}
}

/**
 * What the page says about the subscription behind its vault (TOL-640): a trial's last days, a
 * failed payment, and an ended one, which leaves the vault to be read by everybody it is shared
 * with.
 */
export function SubscriptionNotices({
	locale,
	onExport,
}: SubscriptionNoticesProps) {
	const { status, account } = useAccount();
	useEffect(watchSharedVault, []);
	if (status !== "ready" || !account) return null;
	if (showsOthersVault()) return <MemberNotice locale={locale} />;
	const plan = planOf(account);
	return plan && <OwnNotice plan={plan} locale={locale} onExport={onExport} />;
}
