import { useCallback, useMemo, useState } from "react";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import {
	type DeletedNotesSoFar,
	deletedSince,
	firstDeletedNotes,
	moreDeletedNotes,
} from "../../lib/deletedNotes/deletedNotesParts";
import { useDeletedNotesChanges } from "../../lib/deletedNotes/deletedNotesStore";
import type { RemoteNoteHistory } from "../../lib/noteHistory/noteHistoryClient";
import { useServerAnswer } from "./useServerAnswer";

/** The part the list goes on with. */
export interface NextPart {
	/** Where it begins; another one for every part. */
	cursor: string;
	load: (client: RemoteNoteHistory) => Promise<void>;
}

export interface DeletedNotesParts {
	/** Null while there is nothing to show. */
	list: DeletedNotesSoFar | null;
	/** Null unless the list couldn't be loaded. */
	retry: (() => void) | null;
	/** Null when all of them are here. */
	nextPart: NextPart | null;
}

/** The server no longer knows where the list went on, because the vault's history was replaced. */
function isPlaceGone(problem: unknown): boolean {
	return problem instanceof RemoteError && problem.status === 400;
}

interface LongerList {
	list: DeletedNotesSoFar | null;
	grow: (longer: DeletedNotesSoFar) => void;
}

/** What was added to a start counts until the list is read from the start again. */
function useLongerList(start: DeletedNotesSoFar | null): LongerList {
	const [longer, setLonger] = useState<{
		start: DeletedNotesSoFar | null;
		list: DeletedNotesSoFar;
	} | null>(null);
	const grow = useCallback(
		(list: DeletedNotesSoFar) => setLonger({ start, list }),
		[start],
	);
	return { list: longer?.start === start ? longer.list : start, grow };
}

function useNextPart(
	{ list, grow }: LongerList,
	startOver: () => void,
): NextPart | null {
	return useMemo(() => {
		if (!list?.next) return null;
		const cursor = list.next;
		const load = async (client: RemoteNoteHistory) => {
			try {
				grow(await moreDeletedNotes(client, list, cursor));
			} catch (error) {
				if (isPlaceGone(error)) startOver();
				throw error;
			}
		};
		return { cursor, load };
	}, [list, grow, startOver]);
}

/** The notes deleted in so many months, or ever with null, as far as they were asked for. */
export function useDeletedNotesParts(months: number | null): DeletedNotesParts {
	const ask = useCallback(
		(client: RemoteNoteHistory) =>
			firstDeletedNotes(client, deletedSince(months, new Date())),
		[months],
	);
	const { loaded, retry } = useServerAnswer(ask, useDeletedNotesChanges());
	const longerList = useLongerList(
		loaded.status === "ready" ? loaded.value : null,
	);
	return {
		list: longerList.list,
		retry: loaded.status === "failed" ? retry : null,
		nextPart: useNextPart(longerList, retry),
	};
}
