import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

const STARTUP_SHELL_FALLBACK_NODE_KEY = '__tolariaStartupShellFallbackNode'

function indexHtml(): string {
  return readFileSync(`${process.cwd()}/index.html`, 'utf8')
}

function inlineScriptsFromIndex(): string[] {
  return [...indexHtml().matchAll(/<script>\s*([\s\S]*?)\s*<\/script>/g)].map((match) => match[1])
}

function startupRootContentFromIndex(): string {
  const match = indexHtml().match(
    /<div id="root">([\s\S]*?)<\/div>\s*<script>[\s\S]*?__tolariaStartupShellFallbackNode/,
  )
  if (!match) throw new Error('index.html startup shell root was not found')
  return match[1]
}

function firstInlineScriptFromIndex(): string {
  const script = inlineScriptsFromIndex()[0]
  if (!script) throw new Error('index.html startup script was not found')
  return script
}

describe('index startup script', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
    document.documentElement.removeAttribute('data-startup-shell')
    localStorage.clear()
    sessionStorage.clear()
  })

  /** What the shell shows of the window before the app is there; null for all of it. */
  function startupShellAt(address: string): string | null {
    window.history.replaceState(null, '', address)
    new Function(firstInlineScriptFromIndex())()
    return document.documentElement.getAttribute('data-startup-shell')
  }

  function rememberGuests(guests: Record<string, boolean>): void {
    localStorage.setItem('tolaria:hosted-account', JSON.stringify({ account: null, vaults: {}, guests }))
  }

  it('does not ship a visible boot diagnostics element by default', () => {
    const html = indexHtml()

    expect(html).not.toContain('Tolaria boot: HTML parsed')
    expect(html).not.toContain('<pre id="tolaria-boot-diagnostics"')
  })

  it('ships a static startup shell before the React module loads', () => {
    const rootContent = startupRootContentFromIndex()

    expect(rootContent).toContain('id="tolaria-boot-shell"')
    expect(rootContent).toContain('class="startup-shell-fallback"')
    expect(rootContent).toContain('aria-hidden="true"')
  })

  it('captures the static startup shell markup for the React fallback', () => {
    const captureScript = inlineScriptsFromIndex().find((script) =>
      script.includes('__tolariaStartupShellFallbackNode'))
    if (!captureScript) throw new Error('index.html startup shell capture script was not found')

    Reflect.deleteProperty(window, STARTUP_SHELL_FALLBACK_NODE_KEY)
    const parsed = new DOMParser().parseFromString(
      `<div id="root">${startupRootContentFromIndex()}</div>`,
      'text/html',
    )
    document.body.replaceChildren(...parsed.body.childNodes)
    new Function(captureScript)()

    const capturedNode = Reflect.get(window, STARTUP_SHELL_FALLBACK_NODE_KEY)
    expect(capturedNode).toBeInstanceOf(Node)
    expect((capturedNode as Element).querySelector('.startup-shell-fallback__editor-title')).not.toBeNull()
  })

  it('does not show the boot overlay for ResizeObserver loop notifications', () => {
    document.body.replaceChildren()
    new Function(firstInlineScriptFromIndex())()

    const event = new ErrorEvent('error', {
      cancelable: true,
      message: 'ResizeObserver loop completed with undelivered notifications.',
    })
    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(document.body.children).toHaveLength(0)
  })

  it('does not create a visible boot overlay for real startup errors', () => {
    document.body.innerHTML = ''
    new Function(firstInlineScriptFromIndex())()

    window.dispatchEvent(new ErrorEvent('error', {
      message: 'startup failed',
      filename: 'app.js',
      lineno: 1,
      colno: 2,
    }))

    expect(document.body.children).toHaveLength(0)
  })

  it.each(['/', '/?note=plan.md', '/index.html', '/vaults/v_1/', '/vaults/v_1', '/shared/plan'])(
    'waits with the whole window at %s',
    (address) => {
      expect(startupShellAt(address)).toBeNull()
    },
  )

  it.each([
    ['a public link', '/links/abc.d-e_f/', 'note'],
    ['a public link without its last slash', '/links/abc.d-e_f', 'note'],
    ['a single note of someone’s vault', '/vaults/v_1/?note=plan.md', 'note'],
    ['the way to what was shared', '/shared', 'list'],
  ])('waits without a sidebar at %s', (_, address, shell) => {
    expect(startupShellAt(address)).toBe(shell)
  })

  it('keeps the list of someone who has it open beside the note', () => {
    sessionStorage.setItem('tolaria:shared-list-open', 'true')

    expect(startupShellAt('/vaults/v_1/?note=plan.md')).toBe('list')
  })

  it('goes by what the browser knows about the vault before it goes by the address', () => {
    rememberGuests({ '/vaults/v_1': false, '/vaults/v_2': true })

    expect(startupShellAt('/vaults/v_1/?note=plan.md')).toBeNull()
    expect(startupShellAt('/vaults/v_2/')).toBe('note')
  })

  it('waits with the whole window when what the browser knows can’t be read', () => {
    localStorage.setItem('tolaria:hosted-account', '{')

    expect(startupShellAt('/vaults/v_1/?note=plan.md')).toBeNull()
  })
})
