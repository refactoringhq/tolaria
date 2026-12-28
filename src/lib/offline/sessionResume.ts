import {
	getAccount,
	isLoggedOut,
	subscribeAccount,
} from "../account/accountStore";
import { reconnectLiveNotes } from "../liveNoteDocuments";
import { checkVaultAccess } from "../sharing/vaultAccess";
import { requestVaultEntriesReload } from "../vaultEntriesStale";
import { replayOfflineEdits } from "./offlineEditReplay";
import { loadOfflineEdits, offlineEdits } from "./offlineEdits";
import { WEB_OUTBOX } from "./offlineNoteWrites";

/** How long open notes may take to connect again before the rest is sent without them. */
const CONNECT_MS = 10_000;

/**
 * The same person has logged in again (TOL-639): what waited on this device goes out, first
 * through the notes still open, and the page asks again for everything it may have missed.
 * Resolves with the number of notes whose changes the server has now.
 */
export async function resumeAfterLogIn(): Promise<number> {
	await loadOfflineEdits();
	const waiting = offlineEdits().map(({ path }) => path);
	await reconnectLiveNotes(CONNECT_MS);
	const { rejected } = await replayOfflineEdits(WEB_OUTBOX);
	void checkVaultAccess();
	requestVaultEntriesReload();
	const left = new Set([
		...offlineEdits().map(({ path }) => path),
		...rejected,
	]);
	return waiting.filter((path) => !left.has(path)).length;
}

/** Goes on as soon as the person has logged in again, every time. Answers how to stop. */
export function resumeWhenBack(
	onResumed: (changes: number) => void,
): () => void {
	let over = isLoggedOut();
	return subscribeAccount(() => {
		const back = over && getAccount().status === "ready";
		over = isLoggedOut();
		if (back)
			void resumeAfterLogIn()
				.catch(() => 0)
				.then(onResumed);
	});
}
