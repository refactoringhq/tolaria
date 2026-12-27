import { CaretLeft, List } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { type AppLocale, translate } from "../../lib/i18n";
import { trackEvent } from "../../lib/telemetry";
import { PhoneSyncStatus } from "../web-chrome/WebSyncPills";

type PhoneNavigationBarProps = {
	locale: AppLocale;
	placement: "navigation" | "list";
};

/** The button that leaves the navigation. */
const TO_LIST = {
	label: "phone.action.notes",
	testId: "phone-back-to-list",
	Icon: CaretLeft,
} as const;

/** The button that leaves the note list. */
const TO_NAVIGATION = {
	label: "command.group.navigation",
	testId: "phone-open-navigation",
	Icon: List,
} as const;

/** Switches between the phone's navigation drawer and its matching note list. */
export function PhoneNavigationBar({
	locale,
	placement,
}: PhoneNavigationBarProps) {
	const controls = usePhoneNoteStackControls();
	if (!controls.active || controls.pane !== placement) return null;

	const { label, testId, Icon } =
		placement === "navigation" ? TO_LIST : TO_NAVIGATION;
	const switchPane = () => {
		if (placement === "navigation") return controls.showList();
		trackEvent("phone_navigation_opened");
		controls.showNavigation();
	};
	return (
		<div className="app__phone-navigation-bar">
			<Button
				type="button"
				variant="ghost"
				size="sm"
				onClick={switchPane}
				aria-label={translate(locale, label)}
				data-testid={testId}
			>
				<Icon size={16} weight="regular" />
				{translate(locale, label)}
			</Button>
			{placement === "list" && <PhoneSyncStatus locale={locale} />}
		</div>
	);
}
