import {
	Check,
	Export,
	type Icon,
	PencilSimple,
	ShareNetwork,
	SignOut,
	Trash,
	UsersThree,
} from "@phosphor-icons/react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import {
	useCurrentVault,
	useEndedVault,
	useOwnVault,
	useShownVaultLabel,
} from "../../hooks/useCurrentVault";
import { shownName } from "../../lib/account/accountNames";
import type { NamedPerson, OwnVault } from "../../lib/account/accountTypes";
import { type AppLocale, type TranslationKey, translate } from "../../lib/i18n";
import { askToLeave } from "../../lib/sharing/leavingShare";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import { useGivenShare } from "../sharing/useGivenShare";
import { type SharingEntry, useSharingEntry } from "../sharing/useSharingEntry";
import { VaultMenuTrigger } from "../status-bar/VaultMenuTrigger";
import type { WebDialog } from "./WebDialogs";
import { WEB_MENU_CLASS, WebMenuRow, WebMenuSeparator } from "./webMenu";

interface WebVaultMenuProps {
	/** What the vault is stored under, shown until its own name is known. */
	vaultLabel: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onOpenDialog: (dialog: WebDialog) => void;
	/** Only for people who can bring deleted notes back (TOL-642). */
	onOpenDeletedNotes?: () => void;
	onExport: () => void;
	locale: AppLocale;
}

interface VaultRow {
	icon: Icon;
	label: TranslationKey;
	act: () => void;
	testId: string;
}

type VaultRowActions = Pick<
	WebVaultMenuProps,
	"onOpenDialog" | "onOpenDeletedNotes" | "onExport"
>;

function managementRows({
	onOpenDialog,
	onExport,
}: VaultRowActions): VaultRow[] {
	return [
		{
			icon: Export,
			label: "webVaultMenu.export",
			act: onExport,
			testId: "vault-menu-export",
		},
		{
			icon: PencilSimple,
			label: "webVaultMenu.rename",
			act: () => onOpenDialog("renameVault"),
			testId: "vault-menu-rename",
		},
	];
}

/** What the person can do with the vault this page shows. Most of it is for its owner only. */
function vaultRows(
	{ ownVaultId }: SharingEntry,
	ownVault: OwnVault | null,
	actions: VaultRowActions,
): VaultRow[] {
	const { onOpenDialog, onOpenDeletedNotes } = actions;
	const rows: VaultRow[] = [];
	if (ownVaultId) {
		rows.push({
			icon: ShareNetwork,
			label: "webVaultMenu.share",
			act: () => onOpenDialog("shareVault"),
			testId: "vault-menu-share-vault",
		});
	}
	if (onOpenDeletedNotes) {
		rows.push({
			icon: Trash,
			label: "deletedNotes.title",
			act: onOpenDeletedNotes,
			testId: "vault-menu-deleted-notes",
		});
	}
	return ownVault ? [...rows, ...managementRows(actions)] : rows;
}

/** The way out for whoever was given the whole vault. */
function leaveRow(given: IncomingShare, name: string): VaultRow {
	return {
		icon: SignOut,
		label: "sharing.leave.vault",
		act: () => askToLeave(given, given.vault?.name ?? name),
		testId: "vault-menu-leave",
	};
}

function useVaultRows(
	entry: SharingEntry,
	name: string,
	actions: VaultRowActions,
): VaultRow[] {
	const given = useGivenShare(ACCESS_VAULT_SCOPE);
	const rows = vaultRows(entry, useOwnVault(), actions);
	return given ? [...rows, leaveRow(given, name)] : rows;
}

/** What the person may do in someone else's vault: only read once its subscription has ended. */
function useSharedRight({ role }: SharingEntry, locale: AppLocale) {
	const ended = useEndedVault();
	if (!role) return null;
	return translate(
		locale,
		ended ? "subscription.readOnly" : `sharing.role.${role}`,
	);
}

/** Where the own vault is kept, unless it can only be read, or the person's right in someone else's. */
function useVaultDetail(entry: SharingEntry, locale: AppLocale): string | null {
	const right = useSharedRight(entry, locale);
	const ownVault = useOwnVault();
	const ended = useEndedVault();
	if (right || !ownVault) return right;
	if (ended) return translate(locale, "subscription.readOnly");
	return ownVault.kind === "github" ? "GitHub" : "Tolaria Cloud";
}

/** The vault's name and menu in the browser, where a page shows one vault and its sharing. */
export function WebVaultMenu({
	vaultLabel,
	open,
	onOpenChange,
	locale,
	...actions
}: WebVaultMenuProps) {
	const { onOpenDialog } = actions;
	const entry = useSharingEntry();
	const detail = useVaultDetail(entry, locale);
	const name = useShownVaultLabel(vaultLabel, locale);
	const menuLabel = translate(locale, "webVaultMenu.open", { name });
	const rows = useVaultRows(entry, name, actions);
	const pick = (action: () => void) => () => {
		onOpenChange(false);
		action();
	};
	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<PopoverTrigger asChild>
				<VaultMenuTrigger vaultLabel={name} aria-label={menuLabel} />
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={WEB_MENU_CLASS}
				aria-label={menuLabel}
				data-testid="vault-menu-popover"
			>
				<WebMenuRow
					icon={Check}
					label={name}
					detail={detail}
					current
					onSelect={() => onOpenChange(false)}
					testId="vault-menu-current"
				/>
				{entry.available && (
					<WebMenuRow
						icon={UsersThree}
						label={translate(locale, "sharing.sharedWithMe.button")}
						onSelect={pick(() => onOpenDialog("sharedWithMe"))}
						testId="vault-menu-shared-with-me"
					/>
				)}
				{rows.length > 0 && <WebMenuSeparator />}
				{rows.map(({ icon, label, act, testId }) => (
					<WebMenuRow
						key={testId}
						icon={icon}
						label={translate(locale, label)}
						onSelect={pick(act)}
						testId={testId}
					/>
				))}
			</PopoverContent>
		</Popover>
	);
}

/** "Shared by Nora · Can edit": a long name gives way, never what the person may do. */
function SharedBy({
	owner,
	right,
	locale,
}: {
	owner: NamedPerson;
	right: string;
	locale: AppLocale;
}) {
	return (
		<>
			<span className="min-w-0 truncate">
				{translate(locale, "webVaultMenu.sharedBy", { name: shownName(owner) })}
			</span>
			<span className="shrink-0 whitespace-pre">{` · ${right}`}</span>
		</>
	);
}

/** Under the name of someone else's vault: whose it is, and what the person may do in it. */
export function SharedVaultNote({ locale }: { locale: AppLocale }) {
	const entry = useSharingEntry();
	const right = useSharedRight(entry, locale);
	const owner = useCurrentVault()?.owner;
	if (!right || !entry.roleLabel) return null;
	return (
		<p
			className="m-0 -mt-1.5 flex pb-2 pr-4 text-[11px] text-muted-foreground"
			style={{ paddingInlineStart: 42 }}
			data-testid="status-shared-role"
		>
			{owner ? (
				<SharedBy owner={owner} right={right} locale={locale} />
			) : (
				<span className="min-w-0 truncate">
					{translate(locale, entry.roleLabel)}
				</span>
			)}
		</p>
	);
}
