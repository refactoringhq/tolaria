import { DotsThree } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { type AppLocale, translate } from "../../lib/i18n";
import { askToLeave } from "../../lib/sharing/leavingShare";
import { isWholeVault } from "../../lib/sharing/sharesApi";
import type { SharedRow } from "../shared-notes/sharedRows";
import { ShareRow } from "./ShareRow";
import { openIncomingShare } from "./shareView";

interface IncomingShareRowProps {
	row: SharedRow;
	locale: AppLocale;
}

function IncomingShareMenu({ row, locale }: IncomingShareRowProps) {
	const { share, title } = row;
	return (
		<DropdownMenu modal={false}>
			<DropdownMenuTrigger asChild>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={translate(locale, "sharing.sharedWithMe.menu", {
						name: title,
					})}
					data-testid="shared-with-me-menu"
				>
					<DotsThree weight="bold" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				<DropdownMenuItem
					onSelect={() => askToLeave(share, title)}
					data-testid="shared-with-me-leave"
				>
					{translate(locale, "sharing.leave.action")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** A vault's own name doesn't tell it from a note. */
function detailOf({ share, detail }: SharedRow, locale: AppLocale): string {
	if (!isWholeVault(share) || !share.vault?.name) return detail;
	return `${translate(locale, "sharing.people.scopeVault")} · ${detail}`;
}

/** A note or a vault somebody shared, in the "Shared with me" dialog. */
export function IncomingShareRow({ row, locale }: IncomingShareRowProps) {
	const { share, title } = row;
	return (
		<ShareRow
			name={title}
			detail={detailOf(row, locale)}
			testId="shared-with-me-item"
		>
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => openIncomingShare(share)}
				aria-label={translate(locale, "sharing.sharedWithMe.openLabel", {
					name: title,
				})}
				data-testid="shared-with-me-open"
			>
				{translate(locale, "sharing.sharedWithMe.open")}
			</Button>
			<IncomingShareMenu row={row} locale={locale} />
		</ShareRow>
	);
}
