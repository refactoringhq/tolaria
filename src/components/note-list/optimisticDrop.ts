import { type SetStateAction, useCallback, useEffect, useState } from 'react'
import type { VaultEntry } from '../../types'

export const DROP_HIGHLIGHT_MS = 420
export const PENDING_DROP_TIMEOUT_MS = 5000

export type PendingValues<T> = ReadonlyMap<string, T>
export type SetPendingValues<T> = (update: SetStateAction<PendingValues<T>>) => void

export function settlePendingValues<T>(
	pending: PendingValues<T>,
	entries: VaultEntry[],
	read: (entry: VaultEntry) => T | undefined,
	equals: (actual: T, expected: T) => boolean,
): PendingValues<T> {
	if (pending.size === 0) return pending
	const byPath = new Map(entries.map((entry) => [entry.path, entry]))
	const next = new Map(pending)
	for (const [path, expected] of pending) {
		const entry = byPath.get(path)
		const actual = entry && read(entry)
		if (!entry || (actual !== undefined && equals(actual, expected))) next.delete(path)
	}
	return next.size === pending.size ? pending : next
}

export function withoutPendingValue<T>(pending: PendingValues<T>, path: string, expected: T, equals: (left: T, right: T) => boolean): PendingValues<T> {
	const current = pending.get(path)
	if (current === undefined || !equals(current, expected)) return pending
	const next = new Map(pending)
	next.delete(path)
	return next
}

export function usePendingValues<T>(
	entries: VaultEntry[],
	key: string,
	settle: (pending: PendingValues<T>, entries: VaultEntry[]) => PendingValues<T>,
) {
	const [state, setState] = useState(() => ({ entries, key, pending: new Map() as PendingValues<T> }))
	let current = state
	if (state.entries !== entries || state.key !== key) {
		current = { entries, key, pending: settle(state.pending, entries) }
		setState(current)
	}
	const setPending = useCallback<SetPendingValues<T>>((update) => {
		setState((previous) => ({ ...previous, pending: typeof update === 'function' ? update(previous.pending) : update }))
	}, [])
	return [current.pending, setPending] as const
}

export function useDroppedHighlight() {
	const [droppedPath, setDroppedPath] = useState<string | null>(null)
	useEffect(() => {
		if (!droppedPath) return
		const timer = window.setTimeout(() => setDroppedPath(null), DROP_HIGHLIGHT_MS)
		return () => window.clearTimeout(timer)
	}, [droppedPath])
	return [droppedPath, setDroppedPath] as const
}

export function commitOptimisticDrop<T>({
	path,
	value,
	setPending,
	equals,
	write,
}: {
	path: string
	value: T
	setPending: SetPendingValues<T>
	equals: (left: T, right: T) => boolean
	write: () => void
}): void {
	setPending((current) => new Map(current).set(path, value))
	window.setTimeout(() => setPending((current) => withoutPendingValue(current, path, value, equals)), PENDING_DROP_TIMEOUT_MS)
	write()
}
