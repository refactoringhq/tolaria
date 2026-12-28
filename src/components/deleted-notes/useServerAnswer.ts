import { useCallback, useMemo, useState } from "react";
import { LOAD_FAILED, type Loaded, useLoaded } from "../../hooks/useLoaded";
import {
	noteHistoryClient,
	type RemoteNoteHistory,
} from "../../lib/noteHistory/noteHistoryClient";

interface ServerAnswer<T> {
	loaded: Loaded<T>;
	/** Asks from the start, after a failure. */
	retry: () => void;
}

/** What the server says about deleted notes. It is asked again when `ask` or `revision` changes. */
export function useServerAnswer<T>(
	ask: (client: RemoteNoteHistory) => Promise<T>,
	revision = 0,
): ServerAnswer<T> {
	const [client, setClient] = useState(noteHistoryClient);
	const load = useMemo(() => client && (() => ask(client)), [ask, client]);
	const retry = useCallback(() => setClient(noteHistoryClient()), []);
	return { loaded: useLoaded(load, revision) ?? LOAD_FAILED, retry };
}
