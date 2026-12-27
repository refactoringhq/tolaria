import { User } from "@phosphor-icons/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useAccount } from "../../hooks/useAccount";
import { type AppLocale, translate } from "../../lib/i18n";
import { AccountAvatar } from "./AccountAvatar";
import { AccountMenu } from "./AccountMenu";
import { LogOutDialog } from "./LogOutDialog";
import { useLogOut } from "./useLogOut";
import { WEB_MENU_CLASS } from "./webMenu";

interface AccountButtonProps {
	/** Leads to the settings where no sidebar has a button for them (TOL-637). */
	onOpenSettings?: () => void;
	/** In a phone's top bar, as big as a finger needs it. */
	inBar?: boolean;
	locale: AppLocale;
}

const FLOATING = {
	button:
		"floating-pane-control relative w-8 shrink-0 rounded-full p-0 text-sidebar-foreground",
	avatar: "size-full",
	menu: { side: "top", align: "start", sideOffset: 8 },
} as const;

const IN_BAR = {
	button: "size-9 shrink-0 rounded-full p-0",
	avatar: "size-7",
	menu: { side: "bottom", align: "end", sideOffset: 4 },
} as const;

/**
 * The person's initials, first among the floating controls at the bottom of the sidebar, with
 * the menu of their account (TOL-634). A server without accounts has none.
 */
export function AccountButton({
	onOpenSettings,
	inBar = false,
	locale,
}: AccountButtonProps) {
	const state = useAccount();
	const logOut = useLogOut();
	const [open, setOpen] = useState(false);
	if (state.status === "off") return null;
	const user = state.account?.user;
	const label = translate(locale, "accountMenu.label");
	const look = inBar ? IN_BAR : FLOATING;
	const pick = (action: () => void) => () => {
		setOpen(false);
		action();
	};
	return (
		<>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						className={look.button}
						aria-label={label}
						data-testid="account-button"
					>
						{user ? (
							<AccountAvatar user={user} className={look.avatar} />
						) : (
							<User size={16} />
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					{...look.menu}
					className={WEB_MENU_CLASS}
					aria-label={label}
					data-testid="account-menu"
				>
					<AccountMenu
						state={state}
						pick={pick}
						onOpenSettings={onOpenSettings}
						onLogOut={() => void logOut.ask()}
						locale={locale}
					/>
				</PopoverContent>
			</Popover>
			<LogOutDialog
				question={logOut.question}
				open={logOut.open}
				busy={logOut.busy}
				onConfirm={() => void logOut.leave()}
				onCancel={logOut.close}
				locale={locale}
			/>
		</>
	);
}
