import { CaretLeft } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { useCurrentVault } from "../../hooks/useCurrentVault";
import { useSharedListOpen } from "../../hooks/useSharedNotesView";
import { shownName } from "../../lib/account/accountNames";
import { type AppLocale, translate } from "../../lib/i18n";
import { setSharedListOpen } from "../../lib/sharing/sharedList";
import type { SharedNotesReader } from "../../lib/sharing/sharedNotesReader";
import { SharedRoleBadge } from "./SharedRoleBadge";
import { TolariaBrand } from "./TolariaBrand";

interface SharedNoteCrumbsProps {
	reader: SharedNotesReader;
	/** The open note; null when it is gone. */
	notePath: string | null;
	locale: AppLocale;
}

function Divider() {
	return <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />;
}

/** The way back to everything that was shared, while the note is alone in the window. */
function ToSharedList({ locale }: { locale: AppLocale }) {
	if (useSharedListOpen()) return null;
	return (
		<>
			<Button
				type="button"
				variant="ghost"
				size="xs"
				className="-ml-2 shrink-0 text-sm font-medium text-muted-foreground hover:text-foreground"
				onClick={() => setSharedListOpen(true)}
				data-testid="open-shared-list"
			>
				<CaretLeft size={14} />
				{translate(locale, "sharing.sharedWithMe.title")}
			</Button>
			<Divider />
		</>
	);
}

function SharedBy({ locale }: { locale: AppLocale }) {
	const owner = useCurrentVault()?.owner;
	if (!owner) return null;
	return (
		<span className="min-w-0 truncate" data-testid="shared-by">
			{translate(locale, "webVaultMenu.sharedBy", { name: shownName(owner) })}
		</span>
	);
}

/**
 * The start of the note's bar for people who don't have the vault (TOL-637): whose note it is
 * and what they may do with it. They never see its folder, which would name the vault's order.
 */
export function SharedNoteCrumbs({
	reader,
	notePath,
	locale,
}: SharedNoteCrumbsProps) {
	const { active: phone } = usePhoneNoteStackControls();
	const guest = reader === "guest";
	return (
		<div className="breadcrumb-bar__title-content flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
			{!phone && guest && <ToSharedList locale={locale} />}
			{!phone && !guest && (
				<>
					<TolariaBrand />
					<Divider />
				</>
			)}
			<SharedBy locale={locale} />
			{notePath && !(phone && guest) && (
				<SharedRoleBadge notePath={notePath} locale={locale} />
			)}
		</div>
	);
}
