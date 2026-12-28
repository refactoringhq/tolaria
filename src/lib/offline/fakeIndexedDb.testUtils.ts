import { vi } from "vitest";

type Range = { includes: (key: string) => boolean };

const keyRange = {
	bound: (first: string, last: string): Range => ({
		includes: (key) => key >= first && key <= last,
	}),
	upperBound: (last: string, open = false): Range => ({
		includes: (key) => key < last || (!open && key === last),
	}),
	lowerBound: (first: string, open = false): Range => ({
		includes: (key) => key > first || (!open && key === first),
	}),
};

type Request = {
	result?: unknown;
	onsuccess?: () => void;
	onupgradeneeded?: (event: { target: Request }) => void;
};

/** A request answers after the code that made it; its handlers come first, then `after`. */
function answered(run: () => unknown, after?: () => void): Request {
	const request: Request = {};
	queueMicrotask(() => {
		request.result = run();
		request.onupgradeneeded?.({ target: request });
		request.onsuccess?.();
		after?.();
	});
	return request;
}

/** One transaction on a store: it completes once its last request is answered. */
function fakeStore(records: Map<string, unknown>) {
	const transaction: { oncomplete?: () => void } = {};
	let waiting = 0;
	const request = (run: () => unknown) => {
		waiting += 1;
		return answered(run, () => {
			waiting -= 1;
			if (waiting === 0) transaction.oncomplete?.();
		});
	};
	const everything: Range = { includes: () => true };
	const keys = ({ includes } = everything) =>
		[...records.keys()].filter(includes).sort();
	const remove = (gone: string[]) => {
		for (const key of gone) records.delete(key);
	};
	return {
		transaction,
		get: (key: string) => request(() => records.get(key)),
		getAll: (range?: Range) =>
			request(() => keys(range).map((key) => records.get(key))),
		count: (range?: Range) => request(() => keys(range).length),
		put: (value: unknown, key: string) =>
			request(() => records.set(key, value)),
		delete: (which: string | Range) =>
			request(() => remove(typeof which === "string" ? [which] : keys(which))),
		clear: () => request(() => remove(keys())),
	};
}

function fakeDatabase(records: Map<string, unknown>) {
	return {
		objectStoreNames: { contains: () => true },
		deleteObjectStore: () => {},
		createObjectStore: () => {},
		transaction: () => {
			const store = fakeStore(records);
			return Object.assign(store.transaction, { objectStore: () => store });
		},
		close: () => {},
	};
}

/** A browser that keeps databases, each with one store. Answers what lies in one of them. */
export function stubIndexedDb(): (database: string) => Map<string, unknown> {
	const databases = new Map<string, Map<string, unknown>>();
	const recordsOf = (name: string) => {
		const records = databases.get(name) ?? new Map<string, unknown>();
		databases.set(name, records);
		return records;
	};
	vi.stubGlobal("IDBKeyRange", keyRange);
	vi.stubGlobal("indexedDB", {
		open: (name: string) => answered(() => fakeDatabase(recordsOf(name))),
	});
	return recordsOf;
}
