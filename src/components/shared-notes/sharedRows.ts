import { ACCESS_VAULT_SCOPE } from "../../../packages/protocol/src/index";
import { shownName } from "../../lib/account/accountNames";
import { type AppLocale, type TranslationKey, translate } from "../../lib/i18n";
import type { IncomingShare } from "../../lib/sharing/sharesApi";
import type { SharedRole } from "../../lib/sharing/vaultAccess";
import type { VaultEntry } from "../../types";
import { noteName } from "../sharing/shareView";

/** What someone shared, as a row of "Shared with me" shows it. */
export interface SharedRow {
	share: IncomingShare;
	title: string;
	/** Who shared it, and what may be done with it. */
	detail: string;
	/** The note itself, when it is one of the vault this page is open on. */
	entry: VaultEntry | null;
}

interface SharedRowsOptions {
	shares: readonly IncomingShare[];
	/** The notes this page has, which are all of one vault. */
	entries: readonly VaultEntry[];
	vaultId: string | null;
	locale: AppLocale;
}

/** A role as the person who was given it reads it. */
export function ownRoleKey(role: SharedRole): TranslationKey {
	return role === "editor" ? "sharing.role.editor" : "sharedNotes.viewOnly";
}

export function isWholeVault({ scope }: IncomingShare): boolean {
	return scope === ACCESS_VAULT_SCOPE;
}

function titleOf(
	share: IncomingShare,
	entry: VaultEntry | null,
	locale: AppLocale,
): string {
	if (isWholeVault(share))
		return share.vault?.name ?? translate(locale, "sharing.people.scopeVault");
	return entry?.title ?? share.title ?? noteName(share.scope);
}

function detailOf({ owner, role }: IncomingShare, locale: AppLocale): string {
	const mayDo = translate(locale, ownRoleKey(role));
	if (!owner) return mayDo;
	const from = translate(locale, "sharing.sharedWithMe.from", {
		name: shownName(owner),
	});
	return `${from} · ${mayDo}`;
}

export function sharedRowsOf({
	shares,
	entries,
	vaultId,
	locale,
}: SharedRowsOptions): SharedRow[] {
	const loaded = new Map(entries.map((entry) => [entry.path, entry]));
	return shares.map((share) => {
		const here = share.vaultId === vaultId && !isWholeVault(share);
		const entry = here ? (loaded.get(share.scope) ?? null) : null;
		return {
			share,
			title: titleOf(share, entry, locale),
			detail: detailOf(share, locale),
			entry,
		};
	});
}

/** The rows a search leaves: by what they are called, or by who shared them. */
export function matchingRows(rows: SharedRow[], query: string): SharedRow[] {
	if (!query) return rows;
	return rows.filter(({ title, detail }) =>
		`${title}\n${detail}`.toLowerCase().includes(query),
	);
}
