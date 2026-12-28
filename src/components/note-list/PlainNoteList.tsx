import type { ReactNode } from "react";
import type { AppLocale } from "../../lib/i18n";
import { NoteListHeader } from "./NoteListHeader";
import type { useNoteListSearchState } from "./useNoteListSearchState";
import { usePlainListKeys } from "./usePlainListKeys";

interface PlainNoteListProps {
	title: string;
	search: ReturnType<typeof useNoteListSearchState>;
	locale: AppLocale;
	testId: string;
	sidebarCollapsed?: boolean;
	/** No sidebar belongs to this list. */
	withoutSidebar?: boolean;
	/** Puts the list away, where it only stands beside a note for a while. */
	onClose?: () => void;
	/** The rows, or what the list says without any. */
	children: ReactNode;
	/** Stands right below the last row. */
	after?: ReactNode;
}

/** Keeps the last row clear of the controls that float over the bottom of the list. */
export function FloatingControlsSpacer() {
	return <div aria-hidden="true" className="h-14" />;
}

/** What the list says in place of rows. */
export function PlainListText({ children }: { children: ReactNode }) {
	return (
		<p className="m-0 px-4 py-8 text-center text-[13px] text-muted-foreground">
			{children}
		</p>
	);
}

/**
 * A list that takes the note list's place and holds something other than the vault's entries,
 * with the note list's header, search and keys. It has no filters and no menus.
 */
export function PlainNoteList({
	title,
	search,
	testId,
	children,
	after,
	...header
}: PlainNoteListProps) {
	const { onListKeyDown, onSearchKeyDown } = usePlainListKeys(search);
	return (
		<div
			className="flex h-full select-none flex-col overflow-hidden border-r border-border bg-card text-foreground"
			data-collection-layout="list"
			data-testid={testId}
		>
			<div className="flex min-h-0 flex-col overflow-hidden">
				<NoteListHeader
					{...header}
					title={title}
					typeDocument={null}
					isEntityView
					listSort="modified"
					listDirection="desc"
					customProperties={[]}
					searchVisible={search.searchVisible}
					search={search.search}
					isSearching={search.isSearching}
					searchInputRef={search.searchInputRef}
					onSortChange={() => {}}
					onOpenType={() => {}}
					onToggleSearch={search.toggleSearch}
					onSearchChange={search.setSearch}
					onSearchKeyDown={onSearchKeyDown}
				/>
				<div
					className="relative flex min-h-0 flex-col overflow-hidden outline-none"
					role="listbox"
					aria-label={title}
					tabIndex={0}
					onKeyDown={onListKeyDown}
					data-testid="note-list-container"
				>
					<div
						className="relative min-h-0 overflow-y-auto"
						data-virtuoso-scroller="true"
					>
						<div className="relative" data-viewport-type="element">
							{children}
						</div>
					</div>
				</div>
			</div>
			{after}
		</div>
	);
}
