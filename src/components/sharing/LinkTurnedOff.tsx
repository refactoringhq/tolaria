import { useEffect, useState } from "react";
import type { AppLocale } from "../../lib/i18n";
import { AccessRevokedDialog } from "./AccessRevokedDialog";

const RELOADED_KEY = "tolaria:link-reloaded";

function mayReload(): boolean {
	try {
		return sessionStorage.getItem(RELOADED_KEY) !== window.location.pathname;
	} catch {
		return false;
	}
}

function reloadPage(): void {
	sessionStorage.setItem(RELOADED_KEY, window.location.pathname);
	window.location.reload();
}

/**
 * The owner turned a public link off while its note was open (TOL-637). The front answers its
 * address with a page about links that don't work, so the page is loaded again; once, since the
 * app says it itself when it comes back instead.
 */
export function LinkTurnedOff({ locale }: { locale: AppLocale }) {
	const [reloads] = useState(mayReload);
	useEffect(() => {
		if (reloads) reloadPage();
	}, [reloads]);
	if (reloads) return null;
	return (
		<AccessRevokedDialog
			open
			onShowSharedWithMe={() => {}}
			linkVisitor
			locale={locale}
		/>
	);
}
