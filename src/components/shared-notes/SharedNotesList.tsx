import {
	usePhoneNoteOpener,
	usePhoneNoteStackControls,
} from "../../hooks/phoneNoteStackStore";
import { useHasNoVault } from "../../hooks/useAccount";
import { type AppLocale, translate } from "../../lib/i18n";
import { setSharedListOpen } from "../../lib/sharing/sharedList";
import type { VaultEntry } from "../../types";
import {
	FloatingControlsSpacer,
	PlainListText,
	PlainNoteList,
} from "../note-list/PlainNoteList";
import { useNoteListSearchState } from "../note-list/useNoteListSearchState";
import { openIncomingShare } from "../sharing/shareView";
import { AccountButton } from "../web-chrome/AccountButton";
import { PhoneSyncStatus } from "../web-chrome/WebSyncPills";
import { OwnVaultHint } from "./OwnVaultHint";
import { SharedNoteRow } from "./SharedNoteRow";
import { useSharedRowMenu } from "./SharedRowMenu";
import type { SharedRow } from "./sharedRows";
import { TolariaBrand } from "./TolariaBrand";
import { useSharedRows } from "./useSharedRows";

interface SharedNotesListProps {
	/** The notes of this page's vault that were shared with the person. */
	entries: readonly VaultEntry[];
	activePath: string | null;
	onOpenNote: (entry: VaultEntry) => unknown;
	onOpenSettings: () => void;
	locale: AppLocale;
}

/** A phone's top bar above the list. There is no navigation to go to, so the account is here. */
function PhoneListBar({
	locale,
	onOpenSettings,
}: Pick<SharedNotesListProps, "locale" | "onOpenSettings">) {
	const { active, pane } = usePhoneNoteStackControls();
	if (!active || pane !== "list") return null;
	return (
		<div className="app__phone-navigation-bar">
			<span className="ps-2">
				<TolariaBrand />
			</span>
			<div className="ms-auto flex shrink-0 items-center gap-2">
				<PhoneSyncStatus locale={locale} />
				<AccountButton locale={locale} onOpenSettings={onOpenSettings} inBar />
			</div>
		</div>
	);
}

/** Another vault, or a note of this one that was shared since: the app starts over on it. */
function leaveFor({ share }: SharedRow, phone: boolean): void {
	setSharedListOpen(!phone);
	openIncomingShare(share);
}

function isShown({ entry }: SharedRow, activePath: string | null): boolean {
	return entry !== null && entry.path === activePath;
}

/**
 * "Shared with me" beside the note (TOL-637), for people who were given single notes. It holds
 * everything others share with them, whichever vault it is in.
 */
export function SharedNotesList({
	entries,
	activePath,
	onOpenNote,
	onOpenSettings,
	locale,
}: SharedNotesListProps) {
	const { active: phone } = usePhoneNoteStackControls();
	const withoutVault = useHasNoVault();
	const search = useNoteListSearchState();
	const openHere = usePhoneNoteOpener(onOpenNote);
	const { rows, empty } = useSharedRows({
		entries,
		query: search.query,
		locale,
	});
	const { openRowMenu, rowMenu } = useSharedRowMenu(locale);
	const open = (row: SharedRow) => {
		if (row.entry) void openHere(row.entry);
		else leaveFor(row, phone);
	};
	return (
		<>
			<PhoneListBar locale={locale} onOpenSettings={onOpenSettings} />
			<PlainNoteList
				title={translate(locale, "sharing.sharedWithMe.title")}
				search={search}
				locale={locale}
				testId="shared-notes-list"
				withoutSidebar
				onClose={phone ? undefined : () => setSharedListOpen(false)}
				after={withoutVault && <OwnVaultHint locale={locale} />}
			>
				{rows.map((row, index) => (
					<SharedNoteRow
						key={row.share.id}
						row={row}
						index={index}
						selected={isShown(row, activePath)}
						onOpen={open}
						onOpenMenu={openRowMenu}
					/>
				))}
				{empty && <PlainListText>{translate(locale, empty)}</PlainListText>}
				{!withoutVault && <FloatingControlsSpacer />}
			</PlainNoteList>
			{rowMenu}
		</>
	);
}
