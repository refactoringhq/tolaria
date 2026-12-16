import { beforeEach, expect, it, vi } from 'vitest'
import { mobilePaneFooterFrame, mobilePaneFooterRowHeight, mobilePaneFooterScroller } from './mobilePaneFooterLayout'

const native = vi.hoisted(() => ({ os: 'ios' }))
vi.mock('react-native', () => ({ Platform: { get OS() { return native.os } } }))

beforeEach(() => { native.os = 'ios' })

it.each([0, 21, 34])('centers controls within the full footer including a %s-point inset', bottom => {
  const frame = mobilePaneFooterFrame(bottom)
  expect(frame.height).toBe(48 + bottom)
  expect(frame.paddingBottom).toBe(0)
  expect(frame.marginBottom).toBeUndefined()
  expect(frame.alignItems).toBe('center')
  expect(frame.flexShrink).toBe(0)
})

it.each([
  ['3-button', 48],
  ['gesture', 24],
])('keeps the whole control row above the Android %s navigation bar', (_mode, bottom) => {
  native.os = 'android'
  const frame = mobilePaneFooterFrame(bottom)
  expect(frame.height).toBe(mobilePaneFooterRowHeight)
  expect(frame.paddingBottom).toBe(0)
  expect(frame.marginBottom).toBe(bottom)
  expect(frame.alignItems).toBe('center')
  expect(controlSpanAboveScreenBottom(frame)).toEqual({ lowest: bottom, highest: bottom + mobilePaneFooterRowHeight })
})

it('rests the Android row on the keyboard when the keyboard covers the navigation bar', () => {
  native.os = 'android'
  expect(controlSpanAboveScreenBottom(mobilePaneFooterFrame(0))).toEqual({ lowest: 0, highest: mobilePaneFooterRowHeight })
})

it('does not add a second inset when the pane owns the clearance or the keyboard covers it', () => {
  expect(mobilePaneFooterFrame()).toEqual(mobilePaneFooterFrame(0))
  expect(mobilePaneFooterFrame().height).toBeGreaterThanOrEqual(44)
})

it('uses the explicit platform over the running one', () => {
  expect(mobilePaneFooterFrame(48, 'android')).toEqual({ height: 48, marginBottom: 48, paddingBottom: 0, alignItems: 'center', flexShrink: 0 })
  native.os = 'android'
  expect(mobilePaneFooterFrame(34, 'ios')).toEqual({ height: 82, paddingBottom: 0, alignItems: 'center', flexShrink: 0 })
})

it('keeps a scrolling footer one row tall above the Android navigation bar', () => {
  native.os = 'android'
  const footer = mobilePaneFooterScroller(48)
  expect(footer.viewport).toEqual({ height: mobilePaneFooterRowHeight, marginBottom: 48 })
  expect(footer.content.height).toBe(mobilePaneFooterRowHeight)
  expect(footer.content.marginBottom).toBe(0)
})

it('leaves the iOS scrolling footer centered across the home indicator', () => {
  const footer = mobilePaneFooterScroller(34)
  expect(footer.viewport).toEqual({ height: mobilePaneFooterRowHeight + 34 })
  expect(footer.content).toEqual(mobilePaneFooterFrame(34))
})

/** Where 48-point controls centered in the row box land, measured up from the bottom of the screen. */
function controlSpanAboveScreenBottom(frame: ReturnType<typeof mobilePaneFooterFrame>) {
  const below = Number(frame.marginBottom ?? 0) + Number(frame.paddingBottom ?? 0)
  const box = Number(frame.height) - Number(frame.paddingBottom ?? 0)
  const lowest = below + (box - mobilePaneFooterRowHeight) / 2
  return { lowest, highest: lowest + mobilePaneFooterRowHeight }
}
