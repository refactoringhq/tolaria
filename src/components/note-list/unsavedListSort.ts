import { useCallback, useState } from "react";
import type { SortConfig } from "../../utils/noteListHelpers";

export interface UnsavedListSort {
	/** The order chosen here for this list, or null when its stored one counts. */
	sort: SortConfig | null;
	/** Keeps an order for this list; answers false when there is no such list. */
	choose: (sort: SortConfig) => boolean;
}

/**
 * The order of a type's or view's list when it can't be stored there, as in a vault that can only
 * be read: the choice then counts for this list until the page is left.
 */
export function useUnsavedListSort(list: string | null): UnsavedListSort {
	const [chosen, setChosen] = useState<ReadonlyMap<string, SortConfig>>(
		new Map(),
	);
	const choose = useCallback(
		(sort: SortConfig) => {
			if (!list) return false;
			setChosen((before) => new Map(before).set(list, sort));
			return true;
		},
		[list],
	);
	return { sort: (list && chosen.get(list)) || null, choose };
}
