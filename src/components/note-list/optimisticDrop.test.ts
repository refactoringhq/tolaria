import { describe, expect, it } from 'vitest'
import { makeEntry } from '../../test-utils/noteListTestUtils'
import { settlePendingValues, withoutPendingValue } from './optimisticDrop'

const entry = makeEntry({ path: '/vault/a.md', title: 'A', status: 'Doing' })

describe('optimistic drop values', () => {
	it('settles confirmed values and missing entries while retaining stale vault values', () => {
		const pending = new Map([
			[entry.path, 'Done'],
			['/vault/missing.md', 'Done'],
		])

		expect(settlePendingValues(pending, [entry], (item) => item.status, Object.is)).toEqual(
			new Map([[entry.path, 'Done']]),
		)
		expect(
			settlePendingValues(
				pending,
				[{ ...entry, status: 'Done' }],
				(item) => item.status,
				Object.is,
			),
		).toEqual(new Map())
	})

	it('only removes a timed out value when it is still the current pending value', () => {
		const current = new Map([[entry.path, 'Done']])
		expect(withoutPendingValue(current, entry.path, 'Later', Object.is)).toBe(current)
		expect(withoutPendingValue(current, entry.path, 'Done', Object.is)).toEqual(new Map())
	})
})
