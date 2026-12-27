import {
	BookOpen,
	CreditCard,
	SignIn,
	SignOut,
	UserCircle,
} from "@phosphor-icons/react";
import { TOLARIA_DOCS_URL } from "../../constants/feedback";
import { shownName } from "../../lib/account/accountNames";
import { openLogIn, openPage } from "../../lib/account/accountPages";
import type { AccountState } from "../../lib/account/accountStore";
import type {
	AccountBilling,
	AccountUser,
} from "../../lib/account/accountTypes";
import { type AppLocale, translate } from "../../lib/i18n";
import { openExternalUrl } from "../../utils/url";
import { AccountAvatar } from "./AccountAvatar";
import { billingDetail } from "./billingDetail";
import { WebMenuRow, WebMenuSeparator } from "./webMenu";

interface AccountMenuProps {
	state: AccountState;
	/** Closes the menu before a row does what it says. */
	pick: (action: () => void) => () => void;
	onLogOut: () => void;
	locale: AppLocale;
}

function openDocs(): void {
	void openExternalUrl(TOLARIA_DOCS_URL);
}

/** Who is logged in: their name, and below it the address or username that isn't the name. */
function AccountHead({ user }: { user: AccountUser }) {
	const name = shownName(user);
	const github = user.github && `@${user.github}`;
	const detail = [user.email, github].find((text) => text && text !== name);
	return (
		<>
			<div className="flex items-center gap-2 px-2 py-1.5">
				<AccountAvatar user={user} className="size-7" />
				<div className="min-w-0">
					<p className="m-0 truncate text-sm font-medium text-foreground">
						{name}
					</p>
					{detail && (
						<p className="m-0 truncate text-xs text-muted-foreground">
							{detail}
						</p>
					)}
				</div>
			</div>
			<WebMenuSeparator />
		</>
	);
}

function PersonRows({
	billing,
	pick,
	locale,
}: Pick<AccountMenuProps, "pick" | "locale"> & {
	billing: AccountBilling | null;
}) {
	return (
		<>
			<WebMenuRow
				icon={UserCircle}
				label={translate(locale, "accountMenu.settings")}
				onSelect={pick(() => openPage("/account"))}
				testId="account-menu-account"
			/>
			{billing && (
				<WebMenuRow
					icon={CreditCard}
					label={translate(locale, "accountMenu.billing")}
					detail={billingDetail(billing, locale)}
					onSelect={pick(() => openPage("/billing"))}
					testId="account-menu-billing"
				/>
			)}
		</>
	);
}

/** What the account button opens: the person's pages for one who is logged in, else the way in. */
export function AccountMenu({
	state: { status, account },
	pick,
	onLogOut,
	locale,
}: AccountMenuProps) {
	const user = account?.user ?? null;
	const loggedIn = status === "ready" && user !== null;
	return (
		<>
			{user && <AccountHead user={user} />}
			{loggedIn && (
				<PersonRows
					billing={account?.billing ?? null}
					pick={pick}
					locale={locale}
				/>
			)}
			{!loggedIn && status !== "unknown" && (
				<WebMenuRow
					icon={SignIn}
					label={translate(locale, "accountMenu.logIn")}
					onSelect={pick(openLogIn)}
					testId="account-menu-log-in"
				/>
			)}
			<WebMenuRow
				icon={BookOpen}
				label={translate(locale, "accountMenu.docs")}
				leaves
				onSelect={pick(openDocs)}
				testId="account-menu-docs"
			/>
			{loggedIn && (
				<>
					<WebMenuSeparator />
					<WebMenuRow
						icon={SignOut}
						label={translate(locale, "accountMenu.logOut")}
						onSelect={pick(onLogOut)}
						testId="account-menu-log-out"
					/>
				</>
			)}
		</>
	);
}
