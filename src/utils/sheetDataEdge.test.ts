import { describe, expect, it } from 'vitest'
import { dataEdgeIndex } from './sheetDataEdge'

describe('dataEdgeIndex', () => {
  const occupied = new Set([2, 3, 4, 8])

  it.each([
    ['the end of the current block', 2, 1, 4],
    ['the next block from the end of one', 4, 1, 8],
    ['the next block from an empty cell', 5, 1, 8],
    ['the grid edge after the last block', 8, 1, 100],
    ['the start of the current block', 4, -1, 2],
    ['the previous block', 8, -1, 4],
    ['the first cell before all data', 2, -1, 1],
  ] as const)('finds %s', (_name, from, step, expected) => {
    expect(dataEdgeIndex(occupied, from, step, 100)).toBe(expected)
  })
})
