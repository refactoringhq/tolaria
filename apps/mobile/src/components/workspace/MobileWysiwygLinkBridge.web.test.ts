import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@10play/tentap-editor/web', () => ({
  BridgeExtension: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  LinkBridge: {
    name: 'link',
    tiptapExtension: { extend: (options: object) => options }
  },
  Plugin: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  TenTapStartKit: [{ name: 'link' }]
}))

import {
  handleMobileLinkClick,
  handleMobileLinkContextMenu,
  mobileWikilinkStartKit
} from './MobileWysiwygLinkBridge.web'

function touchHandlers() {
  const link = mobileWikilinkStartKit().find(extension => extension.name === 'link') as unknown as {
    tiptapExtension: {
      addProseMirrorPlugins: (this: { parent: () => never[] }) => Array<{
        props: {
          handleDOMEvents: Record<string, (view: never, event: Event) => boolean>
        }
      }>
    }
  }
  return link.tiptapExtension.addProseMirrorPlugins.call({
    parent: () => []
  })[0].props.handleDOMEvents
}

const originalWindow = globalThis.window

afterEach(() => {
  vi.stubGlobal('window', originalWindow)
})

describe('handleMobileLinkContextMenu', () => {
  it('sends a long-pressed link to the native bridge and suppresses the web context menu', () => {
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const preventDefault = vi.fn()
    const anchor = { getAttribute: vi.fn(() => 'https://example.com') }
    const target = { closest: vi.fn(() => anchor), parentElement: null }

    expect(
      handleMobileLinkContextMenu({}, {
        target,
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'action',
        payload: {
          type: 'mobile-open-link',
          payload: { href: 'https://example.com', intent: 'menu' }
        }
      })
    )
    expect(preventDefault).toHaveBeenCalledOnce()
  })

  it('leaves the context menu alone when the gesture is outside a link', () => {
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const preventDefault = vi.fn()
    const target = { closest: vi.fn(() => null), parentElement: null }

    expect(
      handleMobileLinkContextMenu({}, {
        target,
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(false)
    expect(postMessage).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
  })

  it('finds a link when the context menu target is a text node', () => {
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const preventDefault = vi.fn()
    const anchor = {
      closest: vi.fn(() => anchor),
      getAttribute: vi.fn(() => 'https://example.com')
    }

    expect(
      handleMobileLinkContextMenu({}, {
        target: { parentElement: anchor },
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledWith(expect.stringContaining('https://example.com'))
    expect(preventDefault).toHaveBeenCalledOnce()
  })

  it('installs the link gesture plugin on the TenTap link extension', () => {
    const linkBridge = mobileWikilinkStartKit().find(
      extension => extension.name === 'link'
    ) as unknown as {
      tiptapExtension: {
        addProseMirrorPlugins: (this: { parent: () => never[] }) => Array<{
          props: unknown
        }>
      }
    }

    const plugins = linkBridge.tiptapExtension.addProseMirrorPlugins.call({
      parent: () => []
    })
    expect(plugins).toHaveLength(1)
    expect(plugins[0].props).toHaveProperty('handleDOMEvents.contextmenu')
    expect(plugins[0].props).toHaveProperty('handleDOMEvents.pointerdown')
    expect(linkBridge).toHaveProperty(
      'extendCSS',
      expect.stringContaining('-webkit-touch-callout:none')
    )

    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const preventDefault = vi.fn()
    const target = {
      closest: () => ({ getAttribute: () => 'tolaria://wikilink/Note' }),
      parentElement: null
    }
    const handlers = plugins[0].props as {
      handleDOMEvents: {
        contextmenu: (view: unknown, event: MouseEvent) => boolean
      }
    }
    expect(
      handlers.handleDOMEvents.contextmenu({}, {
        target,
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledWith(expect.stringContaining('tolaria://wikilink/Note'))
  })

  it('opens the native menu for a stationary touch long press', () => {
    vi.useFakeTimers()
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const preventDefault = vi.fn()
    const anchor = {
      closest: () => anchor,
      getAttribute: () => 'https://example.com'
    }
    const target = { closest: () => anchor }
    const handlers = touchHandlers()

    const downResult = handlers.pointerdown(
      { hasFocus: () => true } as never,
      {
        target,
        pointerType: 'touch',
        clientX: 10,
        clientY: 20
      } as unknown as Event
    )
    expect(downResult).toBe(false)
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(500)
    expect(postMessage).toHaveBeenCalledWith(expect.stringContaining('"intent":"menu"'))

    const clickResult = handlers.click(
      { hasFocus: () => true } as never,
      {
        target,
        preventDefault
      } as unknown as Event
    )
    expect(clickResult).toBe(true)
    expect(preventDefault).toHaveBeenCalledOnce()
    expect(postMessage).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it.each([
    [
      'pointer up',
      (handlers: ReturnType<typeof touchHandlers>) => handlers.pointerup({} as never, {} as Event)
    ],
    [
      'pointer move',
      (handlers: ReturnType<typeof touchHandlers>) =>
        handlers.pointermove(
          {} as never,
          {
            clientX: 30,
            clientY: 20
          } as unknown as Event
        )
    ]
  ])('cancels a touch long press on %s', (_reason, cancel) => {
    vi.useFakeTimers()
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const target = {
      closest: () => ({ getAttribute: () => 'https://example.com' })
    }
    const handlers = touchHandlers()
    handlers.pointerdown(
      {} as never,
      {
        target,
        pointerType: 'touch',
        clientX: 10,
        clientY: 20
      } as unknown as Event
    )
    cancel(handlers)
    vi.advanceTimersByTime(500)
    expect(postMessage).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('keeps a focused plain tap in the editor for cursor placement', () => {
    const preventDefault = vi.fn()
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const target = {
      closest: () => ({ getAttribute: () => 'https://example.com' })
    }

    expect(handleMobileLinkClick({ target, preventDefault } as unknown as MouseEvent, true)).toBe(
      false
    )
    expect(postMessage).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
  })

  it('opens a link on modifier click even when the editor is focused', () => {
    const preventDefault = vi.fn()
    const postMessage = vi.fn()
    vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
    const target = {
      closest: () => ({ getAttribute: () => 'https://example.com' })
    }

    expect(
      handleMobileLinkClick(
        { target, metaKey: true, preventDefault } as unknown as MouseEvent,
        true
      )
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'action',
        payload: {
          type: 'mobile-open-link',
          payload: { href: 'https://example.com', intent: 'open' }
        }
      })
    )
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})
