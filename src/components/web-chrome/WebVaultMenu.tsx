import {
	Check,
	Export,
	type Icon,
	PencilSimple,
	ShareNetwork,
	UsersThree,
} from "@phosphor-icons/react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	useCurrentVault,
	useOwnVault,
	useShownVaultLabel,
} from "../../hooks/useCurrentVault";
import { shownName } from "../../lib/account/accountNames";
import type { NamedPerson, OwnVault } from "../../lib/account/accountTypes";
import { type AppLocale, type TranslationKey, translate } from "../../lib/i18n";
import type { SharedRole } from "../../lib/sharing/vaultAccess";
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
	onExport: () => void;
	locale: AppLocale;
}

interface OwnVaultRow {
	icon: Icon;
	label: TranslationKey;
	act: () => void;
	testId: string;
}

/** What the owner can do with the vault this page shows; nothing in someone else's. */
function ownVaultRows(
	{ ownVaultId }: SharingEntry,
	ownVault: OwnVault | null,
	{
		onOpenDialog,
		onExport,
	}: Pick<WebVaultMenuProps, "onOpenDialog" | "onExport">,
): OwnVaultRow[] {
	const share: OwnVaultRow = {
		icon: ShareNetwork,
		label: "webVaultMenu.share",
		act: () => onOpenDialog("shareVault"),
		testId: "vault-menu-share-vault",
	};
	const manage: OwnVaultRow[] = [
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
	return [...(ownVaultId ? [share] : []), ...(ownVault ? manage : [])];
}

/** Where the own vault is kept, or what the person may do in someone else's. */
function vaultDetail(
	{ role }: SharingEntry,
	ownVault: OwnVault | null,
	locale: AppLocale,
): string | null {
	if (role) return translate(locale, `sharing.role.${role}`);
	if (!ownVault) return null;
	return ownVault.kind === "github" ? "GitHub" : "Tolaria Cloud";
}

/** The vault's name and menu in the browser, where a page shows one vault and its sharing. */
export function WebVaultMenu({
	vaultLabel,
	open,
	onOpenChange,
	onOpenDialog,
	onExport,
	locale,
}: WebVaultMenuProps) {
	const entry = useSharingEntry();
	const ownVault = useOwnVault();
	const name = useShownVaultLabel(vaultLabel, locale);
	const menuLabel = translate(locale, "webVaultMenu.open", { name });
	const ownRows = ownVaultRows(entry, ownVault, { onOpenDialog, onExport });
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
					detail={vaultDetail(entry, ownVault, locale)}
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
				{ownRows.length > 0 && <WebMenuSeparator />}
				{ownRows.map(({ icon, label, act, testId }) => (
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
	role,
	locale,
}: {
	owner: NamedPerson;
	role: SharedRole;
	locale: AppLocale;
}) {
	return (
		<>
			<span className="min-w-0 truncate">
				{translate(locale, "webVaultMenu.sharedBy", { name: shownName(owner) })}
			</span>
			<span className="shrink-0 whitespace-pre">
				{` · ${translate(locale, `sharing.role.${role}`)}`}
			</span>
		</>
	);
}

/** Under the name of someone else's vault: whose it is, and what the person may do in it. */
export function SharedVaultNote({ locale }: { locale: AppLocale }) {
	const { role, roleLabel } = useSharingEntry();
	const owner = useCurrentVault()?.owner;
	if (!role || !roleLabel) return null;
	return (
		<p
			className="m-0 -mt-1.5 flex pb-2 pr-4 text-[11px] text-muted-foreground"
			style={{ paddingInlineStart: 42 }}
			data-testid="status-shared-role"
		>
			{owner ? (
				<SharedBy owner={owner} role={role} locale={locale} />
			) : (
				<span className="min-w-0 truncate">{translate(locale, roleLabel)}</span>
			)}
		</p>
	);
}
