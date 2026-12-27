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

/**
 * The person's initials, first among the floating controls at the bottom of the sidebar, with
 * the menu of their account (TOL-634). A server without accounts has none.
 */
export function AccountButton({ locale }: { locale: AppLocale }) {
	const state = useAccount();
	const logOut = useLogOut();
	const [open, setOpen] = useState(false);
	if (state.status === "off") return null;
	const user = state.account?.user;
	const label = translate(locale, "accountMenu.label");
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
						className="floating-pane-control relative w-8 shrink-0 rounded-full p-0 text-sidebar-foreground"
						aria-label={label}
						data-testid="account-button"
					>
						{user ? (
							<AccountAvatar user={user} className="size-full" />
						) : (
							<User size={16} />
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					side="top"
					align="start"
					sideOffset={8}
					className={WEB_MENU_CLASS}
					aria-label={label}
					data-testid="account-menu"
				>
					<AccountMenu
						state={state}
						pick={pick}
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
