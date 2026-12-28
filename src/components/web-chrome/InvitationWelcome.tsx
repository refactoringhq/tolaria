import { useCallback, useEffect, useState } from "react";
import { type AppLocale, translate } from "../../lib/i18n";
import { acceptedInvitation } from "../../lib/sharing/invitationWelcome";
import { trackInvitationOpened } from "../../lib/sharing/sharingAnalytics";
import { Toast } from "../Toast";

/** Long enough to read two sentences. */
const WELCOME_MS = 8_000;

/** Says where to find it again, once, to whoever has just accepted an invitation (TOL-638). */
export function InvitationWelcome({ locale }: { locale: AppLocale }) {
	const [scope, setScope] = useState(acceptedInvitation);
	const dismiss = useCallback(() => setScope(null), []);
	useEffect(() => {
		const accepted = acceptedInvitation();
		if (accepted) trackInvitationOpened(accepted);
	}, []);
	return (
		<Toast
			message={scope && translate(locale, `sharing.welcome.${scope}`)}
			duration={WELCOME_MS}
			onDismiss={dismiss}
		/>
	);
}
