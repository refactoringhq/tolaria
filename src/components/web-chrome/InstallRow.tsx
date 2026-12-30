import { DownloadSimple } from "@phosphor-icons/react";
import { type AppLocale, translate } from "../../lib/i18n";
import { askToInstall, useInstallWay } from "../../lib/installApp";
import { WebMenuNote, WebMenuRow } from "./webMenu";

interface InstallRowProps {
	pick: (action: () => void) => () => void;
	locale: AppLocale;
}

/** Tolaria as an app of its own. On an iPhone or iPad no page can ask for it, so the row says how. */
export function InstallRow({ pick, locale }: InstallRowProps) {
	const way = useInstallWay();
	if (way === "none") return null;
	const label = translate(locale, "accountMenu.install");
	if (way === "share") {
		return (
			<WebMenuNote
				icon={DownloadSimple}
				label={label}
				text={translate(locale, "accountMenu.installHint")}
				testId="account-menu-install-hint"
			/>
		);
	}
	return (
		<WebMenuRow
			icon={DownloadSimple}
			label={label}
			onSelect={pick(() => void askToInstall())}
			testId="account-menu-install"
		/>
	);
}
