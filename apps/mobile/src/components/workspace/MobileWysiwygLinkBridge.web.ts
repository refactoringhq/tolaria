import { BridgeExtension, LinkBridge, Plugin, TenTapStartKit } from '@10play/tentap-editor/web'
import { mobileWikilinkHref } from '../../workspace/mobileWikilinks'
import { MobileWysiwygHorizontalRule } from './MobileWysiwygHorizontalRule'
import { mobileWysiwygLinkActionType } from './mobileWysiwygLinkRouting'

type LinkValidationContext = { defaultValidate: (url: string) => boolean }

function allowsMobileLink(url: string, context: LinkValidationContext) {
  const prefix = mobileWikilinkHref('')
  return (url.startsWith(prefix) && url.length > prefix.length) || context.defaultValidate(url)
}

const horizontalRule = new BridgeExtension({
  tiptapExtension: MobileWysiwygHorizontalRule
})

// Configure the web schema itself: native bridge configuration is injected separately.
export function mobileWikilinkStartKit() {
  const link = new BridgeExtension({
    ...LinkBridge,
    extendCSS:
      '.ProseMirror a[href] {-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}',
    tiptapExtension: LinkBridge.tiptapExtension?.extend({
      addOptions() {
        return { ...this.parent?.(), isAllowedUri: allowsMobileLink }
      },
      addProseMirrorPlugins() {
        return [...(this.parent?.() ?? []), createMobileLinkPlugin()]
      }
    })
  })
  return [
    ...TenTapStartKit.map(bridge => (bridge.name === LinkBridge.name ? link : bridge)),
    horizontalRule
  ]
}

function suppressLongPressClick(event: MouseEvent, reset: () => void): true {
  event.preventDefault()
  reset()
  return true
}

type NativeWebViewWindow = Window & {
  ReactNativeWebView?: { postMessage: (message: string) => void }
}

type MobileLinkView = {
  hasFocus?: () => boolean
  posAtDOM?: (node: Node, offset: number) => number
}

type TouchLinkGesture = {
  timer: ReturnType<typeof setTimeout> | null
  anchor: HTMLAnchorElement | null
  view: MobileLinkView | null
  start: { x: number; y: number } | null
  suppressClick: boolean
  lastMenuAt: number
}

function createMobileLinkPlugin() {
  const gesture: TouchLinkGesture = {
    timer: null,
    anchor: null,
    view: null,
    start: null,
    suppressClick: false,
    lastMenuAt: 0
  }
  return new Plugin({
    props: { handleDOMEvents: createMobileLinkEvents(gesture) }
  })
}

function createMobileLinkEvents(gesture: TouchLinkGesture) {
  const cancel = () => cancelTouchLink(gesture)
  return {
    click: (view: MobileLinkView, event: Event) =>
      gesture.suppressClick
        ? suppressLongPressClick(event as MouseEvent, () => {
            gesture.suppressClick = false
          })
        : handleMobileLinkClick(event as MouseEvent, view.hasFocus?.() ?? false, view),
    pointerdown: (view: MobileLinkView, event: Event) => {
      cancel()
      gesture.suppressClick = false
      return beginTouchLink(gesture, view, event as PointerEvent)
    },
    pointermove: (_view: MobileLinkView, event: Event) =>
      moveTouchLink(gesture, event as PointerEvent),
    pointerup: cancel,
    pointercancel: cancel,
    contextmenu: (view: MobileLinkView, event: Event) =>
      handleMobileLinkContextMenuEvent(gesture, view, event as MouseEvent)
  }
}

function beginTouchLink(
  gesture: TouchLinkGesture,
  view: MobileLinkView,
  pointer: PointerEvent
): false {
  if (pointer.pointerType !== 'touch') return false
  gesture.anchor = mobileLinkAnchor(pointer.target)
  if (!gesture.anchor) return false
  gesture.view = view
  gesture.start = { x: pointer.clientX, y: pointer.clientY }
  gesture.timer = setTimeout(() => showTouchLinkMenu(gesture), 500)
  return false
}

function showTouchLinkMenu(gesture: TouchLinkGesture): void {
  if (!gesture.anchor) return
  postMobileLinkAction(
    { target: gesture.anchor, preventDefault() {} } as unknown as MouseEvent,
    'menu',
    gesture.view ?? undefined
  )
  gesture.timer = null
  gesture.suppressClick = true
  gesture.lastMenuAt = Date.now()
}

function moveTouchLink(gesture: TouchLinkGesture, pointer: PointerEvent): false {
  const start = gesture.start
  if (!start) return false
  const movedHorizontally = Math.abs(pointer.clientX - start.x) > 10
  const movedVertically = Math.abs(pointer.clientY - start.y) > 10
  if (movedHorizontally || movedVertically) cancelTouchLink(gesture)
  return false
}

function cancelTouchLink(gesture: TouchLinkGesture): void {
  if (gesture.timer) clearTimeout(gesture.timer)
  gesture.timer = null
  gesture.anchor = null
  gesture.view = null
  gesture.start = null
}

function handleMobileLinkContextMenuEvent(
  gesture: TouchLinkGesture,
  view: MobileLinkView,
  event: MouseEvent
): boolean {
  if (Date.now() - gesture.lastMenuAt >= 1000) return handleMobileLinkContextMenu(view, event)
  event.preventDefault()
  return true
}

export function handleMobileLinkContextMenu(view: MobileLinkView, event: MouseEvent): boolean {
  return postMobileLinkAction(event, 'menu', view)
}

export function handleMobileLinkClick(
  event: MouseEvent,
  _editorWasFocused: boolean,
  view?: MobileLinkView
): boolean {
  if (!event.metaKey && !event.ctrlKey) return false
  return postMobileLinkAction(event, 'open', view)
}

function postMobileLinkAction(
  event: MouseEvent,
  intent: 'menu' | 'open',
  view?: MobileLinkView
): boolean {
  const anchor = mobileLinkAnchor(event.target)
  if (!anchor) return false
  const href = anchor.getAttribute('href')
  const webView = (window as NativeWebViewWindow).ReactNativeWebView
  if (!href || !webView) return false

  const selection = linkSelection(view, anchor)
  const payload = {
    href,
    intent,
    ...(anchor.textContent ? { label: anchor.textContent } : {}),
    ...(selection ? { selection } : {})
  }
  webView.postMessage(
    JSON.stringify({
      type: 'action',
      payload: { type: mobileWysiwygLinkActionType, payload }
    })
  )
  event.preventDefault()
  return true
}

function mobileLinkAnchor(target: EventTarget | null): HTMLAnchorElement | null {
  const element = target as (Element & { parentElement?: Element | null }) | null
  return (
    (typeof element?.closest === 'function'
      ? element.closest<HTMLAnchorElement>('a[href]')
      : null) ??
    element?.parentElement?.closest<HTMLAnchorElement>('a[href]') ??
    null
  )
}

function linkSelection(
  view: MobileLinkView | undefined,
  anchor: HTMLAnchorElement
): { from: number; to: number } | undefined {
  if (!view?.posAtDOM) return undefined
  try {
    const from = view.posAtDOM(anchor, 0)
    const to = view.posAtDOM(anchor, anchor.childNodes.length)
    return Number.isFinite(from) && Number.isFinite(to) && to > from ? { from, to } : undefined
  } catch {
    return undefined
  }
}
