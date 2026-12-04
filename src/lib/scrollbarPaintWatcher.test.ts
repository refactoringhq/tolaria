import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchScrollbarPaint } from './scrollbarPaintWatcher'

const SETTLE_MS = 50

function makeScroller(): HTMLDivElement {
  const scroller = document.createElement('div')
  scroller.setAttribute('style', 'overflow-y: auto; height: 10px;')
  document.body.append(scroller)
  return scroller
}

function setOverflow(element: HTMLElement, overflowing: boolean): void {
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: 100 })
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: overflowing ? 500 : 100 })
}

function rebuildCount(spy: ReturnType<typeof vi.spyOn>): number {
  return spy.mock.calls.filter((call: unknown[]) => call[0] === 'overflow' && call[1] === 'hidden').length
}

async function settle(): Promise<void> {
  await Promise.resolve()
  vi.advanceTimersByTime(SETTLE_MS)
}

describe('watchScrollbarPaint', () => {
  let stop: () => void = () => undefined

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    stop()
    vi.useRealTimers()
    document.body.replaceChildren()
  })

  it('repaints a scroll container once, when content added after start-up first makes it overflow', async () => {
    const scroller = makeScroller()
    setOverflow(scroller, false)
    const setProperty = vi.spyOn(scroller.style, 'setProperty')
    stop = watchScrollbarPaint(document, SETTLE_MS)

    scroller.append(document.createElement('p'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(0)

    setOverflow(scroller, true)
    scroller.append(document.createElement('p'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(1)
    expect(scroller).toHaveAttribute('style', 'overflow-y: auto; height: 10px;')

    scroller.append(document.createElement('p'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(1)
  })

  it('repaints scroll containers that mount already overflowing, and after the window resizes', async () => {
    stop = watchScrollbarPaint(document, SETTLE_MS)
    const panel = document.createElement('section')
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    setOverflow(scroller, true)
    const setProperty = vi.spyOn(scroller.style, 'setProperty')
    panel.append(scroller)
    document.body.append(panel)
    await settle()
    expect(rebuildCount(setProperty)).toBe(1)

    setOverflow(scroller, false)
    window.dispatchEvent(new Event('resize'))
    await settle()
    setOverflow(scroller, true)
    window.dispatchEvent(new Event('resize'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(2)
  })

  it('repaints every overflowing scroll container after each window resize, since a resize drops their painted thumbs', async () => {
    const scroller = makeScroller()
    setOverflow(scroller, true)
    const setProperty = vi.spyOn(scroller.style, 'setProperty')
    stop = watchScrollbarPaint(document, SETTLE_MS)

    window.dispatchEvent(new Event('resize'))
    await settle()
    window.dispatchEvent(new Event('resize'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(2)
  })

  it('stops watching when the setting turns off', async () => {
    const scroller = makeScroller()
    setOverflow(scroller, true)
    const setProperty = vi.spyOn(scroller.style, 'setProperty')
    watchScrollbarPaint(document, SETTLE_MS)()

    scroller.append(document.createElement('p'))
    window.dispatchEvent(new Event('resize'))
    await settle()
    expect(rebuildCount(setProperty)).toBe(0)
  })
})
