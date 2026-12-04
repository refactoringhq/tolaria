import { isScrollContainer, rebuildScrollContainers } from './scrollbarVisibility'

const PAINT_SETTLE_MS = 150

function overflows(element: HTMLElement): boolean {
  return element.scrollHeight > element.clientHeight || element.scrollWidth > element.clientWidth
}

function ancestorsAndSelf(element: Element): Element[] {
  const chain: Element[] = []
  for (let current: Element | null = element; current; current = current.parentElement) chain.push(current)
  return chain
}

function subtreeAndSelf(element: Element): Element[] {
  return [element, ...Array.from(element.querySelectorAll('*'))]
}

class ScrollbarPaintWatcher {
  private readonly painted = new WeakSet<HTMLElement>()
  private readonly pending = new Set<Element>()
  private readonly observer: MutationObserver
  private readonly documentObject: Document
  private readonly view: Window
  private readonly settleMs: number
  private timer: number | undefined
  private repaintAll = false

  constructor(documentObject: Document, view: Window, settleMs: number) {
    this.documentObject = documentObject
    this.view = view
    this.settleMs = settleMs
    this.observer = new MutationObserver((records) => this.handleMutations(records))
    this.observer.observe(documentObject.documentElement, { childList: true, subtree: true })
    view.addEventListener('resize', this.handleResize)
  }

  stop(): void {
    this.observer.disconnect()
    this.view.removeEventListener('resize', this.handleResize)
    if (this.timer !== undefined) this.view.clearTimeout(this.timer)
    this.pending.clear()
  }

  private readonly handleResize = (): void => {
    // A window resize drops the painted thumbs of every scroll container, not only new ones.
    this.repaintAll = true
    this.schedule(subtreeAndSelf(this.documentObject.documentElement))
  }

  private handleMutations(records: MutationRecord[]): void {
    for (const record of records) {
      if (record.target instanceof Element) this.schedule(ancestorsAndSelf(record.target))
      for (const node of Array.from(record.addedNodes)) {
        if (node instanceof Element) this.schedule(subtreeAndSelf(node))
      }
    }
  }

  private schedule(elements: Element[]): void {
    for (const element of elements) this.pending.add(element)
    if (this.timer === undefined) this.timer = this.view.setTimeout(() => this.flush(), this.settleMs)
  }

  private flush(): void {
    this.timer = undefined
    const candidates = Array.from(this.pending).filter((element) => isScrollContainer(element, this.view))
    this.pending.clear()
    const repaintAll = this.repaintAll
    this.repaintAll = false
    rebuildScrollContainers(this.documentObject, candidates.filter((element) => this.needsRepaint(element, repaintAll)))
  }

  private needsRepaint(element: HTMLElement, repaintAll: boolean): boolean {
    if (!overflows(element)) {
      this.painted.delete(element)
      return false
    }
    const alreadyPainted = this.painted.has(element)
    this.painted.add(element)
    return repaintAll || !alreadyPainted
  }
}

/**
 * WebKitGTK does not paint the scrollbar of a container that starts to overflow after
 * it was first laid out (e.g. note list rows loading after start-up), nor after a window
 * resize, until it scrolls. While Always show scrollbars is on, repaint a container when it
 * first overflows and every overflowing container after a resize.
 */
export function watchScrollbarPaint(documentObject: Document, settleMs = PAINT_SETTLE_MS): () => void {
  const view = documentObject.defaultView
  if (!view) return () => undefined
  const watcher = new ScrollbarPaintWatcher(documentObject, view, settleMs)
  return () => watcher.stop()
}
