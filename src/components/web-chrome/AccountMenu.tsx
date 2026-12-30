import {
	BookOpen,
	CreditCard,
	GearSix,
	SignIn,
	SignOut,
	UserCircle,
	Vault,
} from "@phosphor-icons/react";
import { TOLARIA_DOCS_URL } from "../../constants/feedback";
import { shownName } from "../../lib/account/accountNames";
import { openLogIn, openPage } from "../../lib/account/accountPages";
import type { AccountState } from "../../lib/account/accountStore";
import type { Account, AccountUser } from "../../lib/account/accountTypes";
import { type AppLocale, translate } from "../../lib/i18n";
import { showsOthersVault } from "../../lib/sharing/sharedVaultLocation";
import { openExternalUrl } from "../../utils/url";
import { AccountAvatar } from "./AccountAvatar";
import { billingDetail } from "./billingDetail";
import { InstallRow } from "./InstallRow";
import { WebMenuRow, WebMenuSeparator } from "./webMenu";

interface AccountMenuProps {
	state: AccountState;
	/** Closes the menu before a row does what it says. */
	pick: (action: () => void) => () => void;
	/** Only where no sidebar has a button for the settings. */
	onOpenSettings?: () => void;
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

/** The person's own places; in someone else's vault, the way back to their own comes first. */
function PersonRows({
	account: { vault, billing },
	pick,
	locale,
}: Pick<AccountMenuProps, "pick" | "locale"> & {
	account: Account;
}) {
	return (
		<>
			{vault && showsOthersVault() && (
				<WebMenuRow
					icon={Vault}
					label={translate(locale, "sharing.sharedWithMe.myVault")}
					onSelect={pick(() => openPage("/"))}
					testId="account-menu-my-vault"
				/>
			)}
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

/** What the menu has for everyone, with or without an account. */
function AppRows({
	pick,
	onOpenSettings,
	locale,
}: Pick<AccountMenuProps, "pick" | "onOpenSettings" | "locale">) {
	return (
		<>
			{onOpenSettings && (
				<WebMenuRow
					icon={GearSix}
					label={translate(locale, "settings.title")}
					onSelect={pick(onOpenSettings)}
					testId="account-menu-settings"
				/>
			)}
			<WebMenuRow
				icon={BookOpen}
				label={translate(locale, "accountMenu.docs")}
				leaves
				onSelect={pick(openDocs)}
				testId="account-menu-docs"
			/>
			<InstallRow pick={pick} locale={locale} />
		</>
	);
}

/** The way in, as soon as the page knows that nobody is logged in. */
function LogInRow({
	status,
	pick,
	locale,
}: Pick<AccountState, "status"> & Pick<AccountMenuProps, "pick" | "locale">) {
	if (status === "unknown") return null;
	return (
		<WebMenuRow
			icon={SignIn}
			label={translate(locale, "accountMenu.logIn")}
			onSelect={pick(openLogIn)}
			testId="account-menu-log-in"
		/>
	);
}

function LogOutRow({
	pick,
	onLogOut,
	locale,
}: Pick<AccountMenuProps, "pick" | "onLogOut" | "locale">) {
	return (
		<>
			<WebMenuSeparator />
			<WebMenuRow
				icon={SignOut}
				label={translate(locale, "accountMenu.logOut")}
				onSelect={pick(onLogOut)}
				testId="account-menu-log-out"
			/>
		</>
	);
}

/** What the account button opens: the person's pages for one who is logged in, else the way in. */
export function AccountMenu({
	state: { status, account },
	pick,
	onOpenSettings,
	onLogOut,
	locale,
}: AccountMenuProps) {
	const user = account?.user ?? null;
	const own = status === "ready" && user ? account : null;
	return (
		<>
			{user && <AccountHead user={user} />}
			{own ? (
				<PersonRows account={own} pick={pick} locale={locale} />
			) : (
				<LogInRow status={status} pick={pick} locale={locale} />
			)}
			<AppRows pick={pick} onOpenSettings={onOpenSettings} locale={locale} />
			{own && <LogOutRow pick={pick} onLogOut={onLogOut} locale={locale} />}
		</>
	);
}
