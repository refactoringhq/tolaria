import type { KeyboardEventHandler, ReactNode } from "react";
import {
	usePhoneNoteOpener,
	usePhoneNoteStackControls,
} from "../../hooks/phoneNoteStackStore";
import { useHasNoVault } from "../../hooks/useAccount";
import { type AppLocale, translate } from "../../lib/i18n";
import { setSharedListOpen } from "../../lib/sharing/sharedList";
import type { VaultEntry } from "../../types";
import { NoteListHeader } from "../note-list/NoteListHeader";
import { useNoteListSearchState } from "../note-list/useNoteListSearchState";
import { openIncomingShare } from "../sharing/shareView";
import { AccountButton } from "../web-chrome/AccountButton";
import { PhoneSyncStatus } from "../web-chrome/WebSyncPills";
import { OwnVaultHint } from "./OwnVaultHint";
import { SharedNoteRow } from "./SharedNoteRow";
import type { SharedRow } from "./sharedRows";
import { TolariaBrand } from "./TolariaBrand";
import { useSharedListKeys } from "./useSharedListKeys";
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

/** As high as its rows, so that what follows the list stands right below them. */
function Rows({
	label,
	onKeyDown,
	children,
}: {
	label: string;
	onKeyDown: KeyboardEventHandler<HTMLElement>;
	children: ReactNode;
}) {
	return (
		<div
			className="relative flex min-h-0 flex-col overflow-hidden outline-none"
			role="listbox"
			aria-label={label}
			tabIndex={0}
			onKeyDown={onKeyDown}
			data-testid="note-list-container"
		>
			<div
				className="relative min-h-0 overflow-y-auto"
				data-virtuoso-scroller="true"
			>
				{children}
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

function NothingHere({ text }: { text: string }) {
	return (
		<p className="m-0 px-4 py-8 text-center text-[13px] text-muted-foreground">
			{text}
		</p>
	);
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
	const keys = useSharedListKeys(search);
	const openHere = usePhoneNoteOpener(onOpenNote);
	const { rows, empty } = useSharedRows({
		entries,
		query: search.query,
		locale,
	});
	const title = translate(locale, "sharing.sharedWithMe.title");
	const open = (row: SharedRow) => {
		if (row.entry) void openHere(row.entry);
		else leaveFor(row, phone);
	};
	return (
		<>
			<PhoneListBar locale={locale} onOpenSettings={onOpenSettings} />
			<div
				className="flex h-full select-none flex-col overflow-hidden border-r border-border bg-card text-foreground"
				data-testid="shared-notes-list"
			>
				<NoteListHeader
					title={title}
					typeDocument={null}
					isEntityView
					withoutSidebar
					onClose={phone ? undefined : () => setSharedListOpen(false)}
					listSort="modified"
					listDirection="desc"
					customProperties={[]}
					searchVisible={search.searchVisible}
					search={search.search}
					isSearching={search.isSearching}
					searchInputRef={search.searchInputRef}
					locale={locale}
					onSortChange={() => {}}
					onOpenType={() => {}}
					onToggleSearch={search.toggleSearch}
					onSearchChange={search.setSearch}
					onSearchKeyDown={keys.onSearchKeyDown}
				/>
				<Rows label={title} onKeyDown={keys.onListKeyDown}>
					{rows.map((row, index) => (
						<SharedNoteRow
							key={row.share.id}
							row={row}
							index={index}
							selected={isShown(row, activePath)}
							onOpen={open}
						/>
					))}
					{empty && <NothingHere text={translate(locale, empty)} />}
					{!withoutVault && <div className="h-14" />}
				</Rows>
				{withoutVault && <OwnVaultHint locale={locale} />}
			</div>
		</>
	);
}
