/**
 * Whether a guest has "Shared with me" open beside the note (TOL-637). The choice belongs to the
 * tab, not to the page: a note from someone else's vault is another page, and the list stays
 * open on the way there.
 */
const KEY = "tolaria:shared-list-open";

let open: boolean | null = null;
const listeners = new Set<() => void>();

function stored(): boolean {
	try {
		return sessionStorage.getItem(KEY) === "true";
	} catch {
		return false;
	}
}

function store(next: boolean): void {
	try {
		if (next) sessionStorage.setItem(KEY, "true");
		else sessionStorage.removeItem(KEY);
	} catch {
		// Without storage the choice lasts as long as the page.
	}
}

export function isSharedListOpen(): boolean {
	open ??= stored();
	return open;
}

export function setSharedListOpen(next: boolean): void {
	if (next === isSharedListOpen()) return;
	open = next;
	store(next);
	for (const listener of listeners) listener();
}

export function subscribeSharedList(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/** Tests only: what a new page of the same tab starts with. */
export function resetSharedListForTests(): void {
	open = null;
	listeners.clear();
}
