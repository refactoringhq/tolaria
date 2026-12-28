import { WarningCircle } from "@phosphor-icons/react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAccount } from "../../hooks/useAccount";
import {
	trackSessionEnded,
	trackSessionResumed,
} from "../../lib/account/accountAnalytics";
import { LOG_IN_AGAIN } from "../../lib/account/accountPages";
import { onReturn } from "../../lib/account/freshness";
import { watchSession } from "../../lib/account/sessionWatch";
import { type AppLocale, createTranslator, translate } from "../../lib/i18n";
import { resumeWhenBack } from "../../lib/offline/sessionResume";
import { Toast } from "../Toast";
import { SessionDialog } from "./SessionDialog";
import { NoticeAction, WebNoticeBar } from "./WebNoticeBar";

const BACK_MS = 5_000;

function isVisible(): boolean {
	return document.visibilityState === "visible";
}

function welcomeBack(changes: number, locale: AppLocale): string {
	const t = createTranslator(locale);
	if (changes === 0) return t("session.back.none");
	if (changes === 1) return t("session.back.one");
	return t("session.back.many", { count: String(changes) });
}

/** How many changes went out after the person logged in again; null once they have read it. */
function useReturn() {
	const [changes, setChanges] = useState<number | null>(null);
	useEffect(
		() =>
			resumeWhenBack((sent) => {
				trackSessionResumed({ changes: sent });
				setChanges(sent);
			}),
		[],
	);
	return { changes, dismiss: useCallback(() => setChanges(null), []) };
}

/** People log in in another tab, so the message waits until they look at this one again. */
function WelcomeBack({ locale }: { locale: AppLocale }) {
	const { changes, dismiss } = useReturn();
	const visible = useSyncExternalStore(onReturn, isVisible);
	return (
		<Toast
			message={
				visible && changes !== null ? welcomeBack(changes, locale) : null
			}
			duration={BACK_MS}
			onDismiss={dismiss}
		/>
	);
}

/** Asks once; whoever goes on without logging in keeps a notice of it in sight. */
function EndedSession({ locale }: { locale: AppLocale }) {
	const [asking, setAsking] = useState(true);
	useEffect(trackSessionEnded, []);
	return (
		<>
			<SessionDialog
				open={asking}
				onLater={() => setAsking(false)}
				locale={locale}
			/>
			{!asking && (
				<WebNoticeBar
					icon={WarningCircle}
					action={
						<NoticeAction asChild>
							<a href={LOG_IN_AGAIN} target="_blank" rel="noopener">
								{translate(locale, "session.over.logIn")}
							</a>
						</NoticeAction>
					}
				>
					{translate(locale, "session.over.notice")}
				</WebNoticeBar>
			)}
		</>
	);
}

/** What the page says when its person's session has ended, and once they are back (TOL-639). */
export function SessionNotices({ locale }: { locale: AppLocale }) {
	const { status } = useAccount();
	useEffect(watchSession, []);
	return (
		<>
			{status === "logged_out" && <EndedSession locale={locale} />}
			<WelcomeBack locale={locale} />
		</>
	);
}
