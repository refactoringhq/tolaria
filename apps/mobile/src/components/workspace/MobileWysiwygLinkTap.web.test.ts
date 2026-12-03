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

import { mobileWikilinkStartKit } from './MobileWysiwygLinkBridge.web'

const originalWindow = globalThis.window

afterEach(() => {
  vi.stubGlobal('window', originalWindow)
})

function tapHandlers() {
  const link = mobileWikilinkStartKit().find(extension => extension.name === 'link') as unknown as {
    tiptapExtension: {
      addProseMirrorPlugins: (this: { parent: () => never[] }) => Array<{
        props: unknown
      }>
    }
  }
  return (
    link.tiptapExtension.addProseMirrorPlugins.call({ parent: () => [] })[0].props as {
      handleDOMEvents: Record<
        string,
        (view: { hasFocus: () => boolean }, event: MouseEvent) => boolean
      >
    }
  ).handleDOMEvents
}

function clickLink(href: string) {
  const postMessage = vi.fn()
  vi.stubGlobal('window', { ReactNativeWebView: { postMessage } })
  const preventDefault = vi.fn()
  const target = {
    closest: () => ({ getAttribute: () => href }),
    parentElement: null
  }
  return { postMessage, preventDefault, target }
}

describe('mobile WYSIWYG link taps', () => {
  it.each([
    ['external URL', 'https://example.com', false],
    ['wikilink', 'tolaria://wikilink/Note', false],
    ['focused link', 'tolaria://wikilink/Note', true]
  ])('leaves a plain %s tap available for cursor placement', (_label, href, focused) => {
    const events = tapHandlers()
    const { postMessage, preventDefault, target } = clickLink(href)
    expect(
      events.click({ hasFocus: () => focused }, {
        target,
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(false)
    expect(postMessage).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
  })

  it('opens modified clicks without requiring prior editor focus', () => {
    const events = tapHandlers()
    const { postMessage, preventDefault, target } = clickLink('tolaria://wikilink/Note')
    expect(
      events.click({ hasFocus: () => false }, {
        target,
        metaKey: true,
        ctrlKey: false,
        preventDefault
      } as unknown as MouseEvent)
    ).toBe(true)
    expect(postMessage).toHaveBeenCalledWith(expect.stringContaining('"intent":"open"'))
    expect(preventDefault).toHaveBeenCalledOnce()
  })
})
