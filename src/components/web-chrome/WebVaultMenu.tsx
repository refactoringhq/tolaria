import { Check, ShareNetwork, UsersThree } from "@phosphor-icons/react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { type AppLocale, translate } from "../../lib/i18n";
import type { SharingDialog } from "../sharing/SharingDialogs";
import { type SharingEntry, useSharingEntry } from "../sharing/useSharingEntry";
import { VaultMenuTrigger } from "../status-bar/VaultMenuTrigger";
import { WEB_MENU_CLASS, WebMenuRow, WebMenuSeparator } from "./webMenu";

interface WebVaultMenuProps {
	vaultLabel: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onOpenSharing: (dialog: SharingDialog) => void;
	locale: AppLocale;
}

interface SharingRowsProps {
	entry: SharingEntry;
	onPick: (dialog: SharingDialog) => void;
	locale: AppLocale;
}

function SharingRows({ entry, onPick, locale }: SharingRowsProps) {
	if (!entry.available) return null;
	return (
		<>
			<WebMenuRow
				icon={UsersThree}
				label={translate(locale, "sharing.sharedWithMe.button")}
				onSelect={() => onPick("sharedWithMe")}
				testId="vault-menu-shared-with-me"
			/>
			{entry.ownVaultId && (
				<>
					<WebMenuSeparator />
					<WebMenuRow
						icon={ShareNetwork}
						label={translate(locale, "webVaultMenu.share")}
						onSelect={() => onPick("shareVault")}
						testId="vault-menu-share-vault"
					/>
				</>
			)}
		</>
	);
}

/** The vault's name and menu in the browser, where a page shows one vault and its sharing. */
export function WebVaultMenu({
	vaultLabel,
	open,
	onOpenChange,
	onOpenSharing,
	locale,
}: WebVaultMenuProps) {
	const entry = useSharingEntry();
	const pick = (dialog: SharingDialog) => {
		onOpenChange(false);
		onOpenSharing(dialog);
	};
	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<PopoverTrigger asChild>
				<VaultMenuTrigger
					vaultLabel={vaultLabel}
					aria-label={translate(locale, "webVaultMenu.open", {
						name: vaultLabel,
					})}
				/>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={WEB_MENU_CLASS}
				aria-label={translate(locale, "webVaultMenu.open", {
					name: vaultLabel,
				})}
				data-testid="vault-menu-popover"
			>
				<WebMenuRow
					icon={Check}
					label={vaultLabel}
					current
					onSelect={() => onOpenChange(false)}
					testId="vault-menu-current"
				/>
				<SharingRows entry={entry} onPick={pick} locale={locale} />
			</PopoverContent>
		</Popover>
	);
}

/** Under the name of someone else's vault: what the user may do in it. */
export function SharedVaultNote({ locale }: { locale: AppLocale }) {
	const { roleLabel } = useSharingEntry();
	if (!roleLabel) return null;
	return (
		<p
			className="m-0 -mt-1.5 truncate pb-2 pr-4 text-[11px] text-muted-foreground"
			style={{ paddingInlineStart: 42 }}
			data-testid="status-shared-role"
		>
			{translate(locale, roleLabel)}
		</p>
	);
}
