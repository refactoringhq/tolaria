/* global document, Event, HTMLElement, localStorage, MessageChannel, performance, requestAnimationFrame, Response, URL, window */

// Synthetic vault fixtures and browser-page helpers for editor-performance-benchmark.mjs.

export function largeMarkdown(sectionCount, title) {
  const paragraphs = Array.from({ length: sectionCount }, (_, index) => {
    const ordinal = index + 1
    return [
      `## Section ${ordinal}`,
      '',
      `Paragraph ${ordinal} keeps the large editor path realistic with **bold text**, *italic text*, `,
      `a wikilink to [[Build Laputa App]], and a [reference link](https://example.com/${ordinal}). `,
      'The text is intentionally long enough to push the source past the worker-backed parser threshold.',
    ].join('')
  })

  return [
    '---',
    `title: ${title}`,
    'type: Note',
    '---',
    '',
    `# ${title}`,
    '',
    ...paragraphs,
  ].join('\n')
}

export function chapteredMarkdown({ chapterCount, paragraphsPerChapter, title }) {
  const chapters = Array.from({ length: chapterCount }, (_, chapterIndex) => {
    const chapter = chapterIndex + 1
    const paragraphs = Array.from({ length: paragraphsPerChapter }, (_, paragraphIndex) => (
      `Paragraph ${chapter}.${paragraphIndex + 1} has ordinary text with **bold** and *italic* words.`
    ))
    return [`## Section ${chapter}`, ...paragraphs].join('\n\n')
  })

  return [`---\ntitle: ${title}\ntype: Note\n---`, `# ${title}`, ...chapters].join('\n\n')
}

export function syntheticEntry({ index = 0, markdown = '', title }) {
  const slug = title.toLowerCase().replace(/\s+/g, '-')
  return {
    aliases: [],
    archived: false,
    belongsTo: [],
    color: null,
    createdAt: 1_700_000_000 + index,
    favorite: false,
    favoriteIndex: null,
    fileSize: markdown.length,
    filename: `${slug}.md`,
    hasH1: true,
    icon: null,
    isA: 'Note',
    listPropertiesDisplay: [],
    modifiedAt: 1_710_000_000 + index,
    order: null,
    organized: false,
    outgoingLinks: ['build-laputa-app'],
    path: `/performance-fixture/${slug}.md`,
    properties: {},
    relationships: {},
    relatedTo: [],
    sidebarLabel: null,
    snippet: 'Synthetic note for editor performance benchmarking.',
    sort: null,
    status: null,
    template: null,
    title,
    view: null,
    visible: null,
    wordCount: 10 * Math.max(1, Math.floor(markdown.length / 280)),
  }
}

export function syntheticVaultEntries(count, primaryEntry = null) {
  const entries = Array.from({ length: count }, (_, index) => {
    const ordinal = index + 1
    return syntheticEntry({
      index,
      markdown: `# Performance Note ${ordinal}\n\nStable fixture body ${ordinal}.`,
      title: `Performance Note ${String(ordinal).padStart(4, '0')}`,
    })
  })
  if (!primaryEntry) return entries
  return [primaryEntry, ...entries.slice(1)]
}

// Page-side helpers below run inside the browser via addInitScript, so they may only
// reference each other and browser globals. They are serialized into one init script.
function pageJsonResponse(value) {
  return new Response(JSON.stringify(value), {
    headers: { 'Content-Type': 'application/json' },
    status: 200,
  })
}

function pageRequestPath(input) {
  const rawUrl = typeof input === 'string'
    ? input
    : input && typeof input === 'object' && 'url' in input
      ? input.url
      : String(input)
  return new URL(rawUrl, window.location.href).pathname
}

function pageSyntheticRoutes(contentRows, syntheticEntries) {
  const listResponse = () => pageJsonResponse(syntheticEntries)
  return new Map([
    ['/api/vault/all-content', () => pageJsonResponse(contentRows)],
    ['/api/vault/content', () => pageJsonResponse({ content: contentRows[0]?.content ?? '' })],
    ['/api/vault/entry', () => pageJsonResponse(syntheticEntries[0])],
    ['/api/vault/list', listResponse],
    ['/api/vault/search', listResponse],
    ['/api/vault/ping', () => new Response('ok', { status: 200 })],
  ])
}

function pageInstallSyntheticFetch({ syntheticContent, syntheticEntries }) {
  const originalFetch = window.fetch.bind(window)
  const contentRows = Object.entries(syntheticContent).map(([path, content]) => ({ content, path }))
  const routes = pageSyntheticRoutes(contentRows, syntheticEntries)
  window.fetch = async (input, init) => {
    const respond = routes.get(pageRequestPath(input))
    if (respond) return respond()
    return originalFetch(input, init)
  }
}

function pageHandlerPatches({ syntheticContent, syntheticEntries }) {
  const contentFor = args => syntheticContent[args?.path] ?? ''
  const entryFor = args => (
    syntheticEntries.find(candidate => candidate.path === args?.path)
    ?? syntheticEntries[0]
  )
  return {
    get_all_content: () => () => syntheticContent,
    get_note_content: () => contentFor,
    list_vault: () => () => syntheticEntries,
    read_vault_snapshot: () => () => syntheticEntries,
    reload_vault: () => () => syntheticEntries,
    reload_vault_entry: () => entryFor,
    validate_note_content: () => args => args?.content === contentFor(args),
  }
}

function pagePatchHandlers(handlers, handlerPatches) {
  if (!handlers || handlers.__editorPerformancePatched) return handlers ?? null
  for (const [name, createHandler] of Object.entries(handlerPatches)) {
    Reflect.set(handlers, name, createHandler(Reflect.get(handlers, name)))
  }
  handlers.__editorPerformancePatched = true
  return handlers
}

function pageInstallSyntheticHandlers(synthetic) {
  const handlerPatches = pageHandlerPatches(synthetic)
  let handlersRef = pagePatchHandlers(window.__mockHandlers, handlerPatches)
  Object.defineProperty(window, '__mockHandlers', {
    configurable: true,
    get() {
      return handlersRef ?? undefined
    },
    set(value) {
      handlersRef = pagePatchHandlers(value, handlerPatches)
    },
  })
}

function pageInstallSyntheticVault(synthetic) {
  globalThis.__TOLARIA_PERFORMANCE_HARNESS__ = true
  localStorage.setItem('tolaria:claude-code-onboarding-dismissed', '1')
  pageInstallSyntheticFetch(synthetic)
  pageInstallSyntheticHandlers(synthetic)
}

const SYNTHETIC_VAULT_PAGE_HELPERS = [
  pageJsonResponse,
  pageRequestPath,
  pageSyntheticRoutes,
  pageInstallSyntheticFetch,
  pageHandlerPatches,
  pagePatchHandlers,
  pageInstallSyntheticHandlers,
  pageInstallSyntheticVault,
]

function syntheticVaultInitScript(synthetic) {
  const helpers = SYNTHETIC_VAULT_PAGE_HELPERS.map(String).join('\n')
  return `(() => {\n${helpers}\npageInstallSyntheticVault(${JSON.stringify(synthetic)})\n})()`
}

async function installSyntheticVault(page, entries, contentByPath) {
  await page.addInitScript(syntheticVaultInitScript({ syntheticContent: contentByPath, syntheticEntries: entries }))
}

export async function measureEditFrame(page) {
  return await page.evaluate(async () => {
    const root = document.querySelector('.bn-editor')
    const editable = root?.querySelector('[contenteditable="true"]') ?? root
    if (!root || !(editable instanceof HTMLElement)) return null

    editable.focus()
    const startedAt = performance.now()
    document.execCommand('insertText', false, 'x')
    await new Promise(resolveFrame => requestAnimationFrame(() => resolveFrame()))
    return performance.now() - startedAt
  })
}

export async function waitForEditableParagraph(page, paragraphLabel) {
  await page.locator('.bn-editor[contenteditable="true"]')
    .getByText(`Paragraph ${paragraphLabel} has`)
    .waitFor({ state: 'visible', timeout: 30_000 })
}

export async function foldSection(page, sectionNumber) {
  const heading = page.locator('.bn-editor [data-content-type="heading"]')
    .getByText(`Section ${sectionNumber}`, { exact: true })
  await heading.hover()
  await page.locator('.bn-side-menu button:has([data-test="headingCollapseToggle"])').click()
  await page.locator('.bn-editor')
    .getByText(`Paragraph ${sectionNumber}.1 has`)
    .waitFor({ state: 'hidden', timeout: 5_000 })
}

export async function placeCaretInParagraph(page, paragraphLabel) {
  await page.locator('.bn-editor').getByText(`Paragraph ${paragraphLabel} has`).click()
}

// Resolves after the style, layout and paint work of the frame that shows the character.
export async function measurePaintedEdit(page) {
  return await page.evaluate(async () => {
    const startedAt = performance.now()
    document.execCommand('insertText', false, 'x')
    await Promise.resolve()
    await new Promise((resolvePaint) => {
      requestAnimationFrame(() => {
        const channel = new MessageChannel()
        channel.port1.onmessage = () => resolvePaint()
        channel.port2.postMessage(null)
      })
    })
    return performance.now() - startedAt
  })
}

function durationFromLog(logs, pattern) {
  for (const line of logs) {
    const match = line.match(pattern)
    if (match?.[1]) return Number(match[1])
  }
  return null
}

export function parsePerfMetrics(perfLogs) {
  return {
    blockApplyMs: durationFromLog(perfLogs, /editorBlockApply .* duration=([\d.]+)ms/),
    blockResolveMs: durationFromLog(perfLogs, /editorBlockResolve .* duration=([\d.]+)ms/),
    noteOpenEditorSwapMs: durationFromLog(perfLogs, /noteOpen .* editorSwap=([\d.]+)ms/),
    noteOpenTotalMs: durationFromLog(perfLogs, /noteOpen .* total=([\d.]+)ms/),
  }
}

export async function openFixturePage({ baseUrl, browser, contentByPath, entries }) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const perfLogs = []
  page.on('console', (message) => {
    const text = message.text()
    if (text.includes('[perf]')) perfLogs.push(text)
  })
  await installSyntheticVault(page, entries, contentByPath)
  await page.goto(baseUrl, { timeout: 90_000, waitUntil: 'domcontentloaded' })
  await page.getByText('Set up later', { exact: true }).click({ timeout: 2_000 }).catch(() => {})
  return { context, page, perfLogs }
}

export async function startupMarkMs(page, phase) {
  const markName = `tolaria:${phase}`
  await page.waitForFunction(
    name => performance.getEntriesByName(name, 'mark').length > 0,
    markName,
    { timeout: 30_000 },
  )
  return await page.evaluate(
    name => performance.getEntriesByName(name, 'mark')[0]?.startTime ?? null,
    markName,
  )
}

export async function measureListScroll(page, entryCount) {
  const scroller = page.locator('[data-testid="virtuoso-scroller"]')
  await scroller.waitFor({ state: 'visible', timeout: 30_000 })
  return await scroller.evaluate(async (element, expectedCount) => {
    const lastRenderedIndex = () => {
      const items = [...document.querySelectorAll('[data-testid="virtuoso-item-list"] [data-index]')]
      return Math.max(...items.map(item => Number(item.getAttribute('data-index') ?? '-1')))
    }
    const startedAt = performance.now()
    element.scrollTop = element.scrollHeight - element.clientHeight
    element.dispatchEvent(new Event('scroll'))
    const targetIndex = Math.floor(expectedCount * 0.9)
    for (let frame = 0; frame < 120 && lastRenderedIndex() < targetIndex; frame += 1) {
      await new Promise(resolveFrame => requestAnimationFrame(resolveFrame))
    }
    if (lastRenderedIndex() < targetIndex) return null
    await new Promise(resolveFrame => requestAnimationFrame(resolveFrame))
    await new Promise(resolveFrame => requestAnimationFrame(resolveFrame))
    return performance.now() - startedAt
  }, entryCount)
}

export async function waitForEditorSection(page, sectionCount) {
  await page.waitForFunction((expectedSectionCount) => {
    const editor = document.querySelector('.bn-editor')
    return editor?.textContent?.includes(`Section ${expectedSectionCount}`) === true
  }, sectionCount, { timeout: 30_000 })
}
