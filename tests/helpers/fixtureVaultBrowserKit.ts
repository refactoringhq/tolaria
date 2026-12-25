import type { FolderNode } from '../../src/types'

/**
 * Browser-side pieces of the fixture vault harness.
 *
 * Every exported `install*InBrowser` function is serialized by Playwright's
 * `page.addInitScript`, so each one must stay self-contained: it may only use
 * browser globals and the shared kit stored on `window.__fixtureVaultKit`.
 * They run in the order listed by `FIXTURE_VAULT_BROWSER_SCRIPTS`.
 */

type FixtureCommandArgs = Record<string, unknown> | undefined
/** A Tauri command argument name, e.g. `path` or `vaultPath`. */
type FixtureCommandKey = string
/** A frontmatter property name as written or as the app sends it, e.g. `Status` or `is_a`. */
type FrontmatterKey = string
type FixtureHandler = (commandArgs?: FixtureCommandArgs) => unknown
type FixtureHandlerMap = Record<string, FixtureHandler>
type MockHandlerMap = Record<string, ((args?: unknown) => unknown)>

interface FrontmatterParts {
  frontmatter: string | null
  body: string
  lineEnding: string
}

interface FrontmatterEntry {
  key: string
  lines: string[]
}

export interface FixtureVaultBrowserConfig {
  dismissedKey: string
  fixtureFolders: FolderNode[]
  fixtureInstalledAiAgents: string[]
  initialIsGitRepo: boolean
  resolvedVaultPath: string
  frontmatterAliasGroups: Array<[string, string[]]>
  canonicalWriteKeys: string[]
  mcpConfigSnippet: string
  settings: Record<string, unknown>
  aiAgentIds: string[]
}

interface FixtureVaultBrowserKit {
  config: FixtureVaultBrowserConfig
  state: { gitRepoReady: boolean }
  nativeFetch: typeof window.fetch
  readJson: (url: string, init?: RequestInit) => Promise<unknown>
  postJson: (url: string, payload: Record<string, unknown>) => Promise<unknown>
  readContent?: (notePath: string) => Promise<string>
  splitFrontmatter?: (content: string) => FrontmatterParts
  splitFrontmatterEntries?: (frontmatter: string) => FrontmatterEntry[]
  joinFrontmatterEntries?: (entries: FrontmatterEntry[], lineEnding: string, body: string) => string
  canonicalFrontmatterWriteKey?: (key: FrontmatterKey) => string
  frontmatterKeysMatch?: (left: FrontmatterKey, right: FrontmatterKey) => boolean
  frontmatterEntryLines?: (writeKey: string, value: unknown) => string[]
  replaceFrontmatterEntry?: (content: string, key: string, value: unknown) => string
  removeFrontmatterEntry?: (content: string, key: string) => string
  persistFrontmatterChange?: (notePath: string, transform: (content: string) => string) => Promise<string>
  readCommandValue?: (commandArgs: FixtureCommandArgs, key: FixtureCommandKey, fallback?: unknown) => unknown
  readCommandString?: (commandArgs: FixtureCommandArgs, key: FixtureCommandKey, fallback?: string) => string
  readVaultList?: (commandArgs?: FixtureCommandArgs, reload?: boolean) => Promise<unknown>
  renameNoteRequest?: (payload: Record<string, unknown>) => Promise<unknown>
  buildStateHandlers?: () => FixtureHandlerMap
  buildReadHandlers?: () => FixtureHandlerMap
  buildWriteHandlers?: () => FixtureHandlerMap
  buildRenameHandlers?: () => FixtureHandlerMap
}

type ReadyKit = Required<FixtureVaultBrowserKit>

declare global {
  interface Window {
    __fixtureVaultKit?: FixtureVaultBrowserKit
  }
}

export function installFixtureVaultKitInBrowser(config: FixtureVaultBrowserConfig): void {
  localStorage.clear()
  localStorage.setItem(config.dismissedKey, '1')
  const nativeFetch = window.fetch.bind(window)

  const readJson = async (url: string, init?: RequestInit) => {
    const response = await nativeFetch(url, init)
    if (!response.ok) {
      let message = `HTTP ${response.status}`
      try {
        const body = await response.json() as { error?: string }
        message = body.error ?? message
      } catch {
        // Preserve the HTTP status fallback when the body is not JSON.
      }
      throw new Error(message)
    }
    return response.json()
  }

  window.__fixtureVaultKit = {
    config,
    state: { gitRepoReady: config.initialIsGitRepo },
    nativeFetch,
    readJson,
    postJson: (url, payload) => readJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  }
}

export function installFixtureVaultPingStubInBrowser(): void {
  const { nativeFetch } = window.__fixtureVaultKit as ReadyKit
  const requestUrlOf = (input: RequestInfo | URL) => typeof input === 'string'
    ? input
    : input instanceof Request
      ? input.url
      : input.toString()

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl = requestUrlOf(input)
    if (requestUrl.endsWith('/api/vault/ping') || requestUrl.includes('/api/vault/ping?')) {
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }))
    }
    return nativeFetch(input, init)
  }
}

export function installFixtureFrontmatterSplitInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const FRONTMATTER_DELIMITER = '---'
  const DEFAULT_FRONTMATTER_LINE_ENDING = '\n'
  const detectLineEnding = (content: string) => content.startsWith(`${FRONTMATTER_DELIMITER}\r\n`)
    ? '\r\n'
    : content.startsWith(`${FRONTMATTER_DELIMITER}\n`)
      ? '\n'
      : null

  kit.splitFrontmatter = (content) => {
    const noFrontmatter = { frontmatter: null, body: content, lineEnding: DEFAULT_FRONTMATTER_LINE_ENDING }
    const lineEnding = detectLineEnding(content)
    if (!lineEnding) return noFrontmatter

    const afterOpen = content.slice(FRONTMATTER_DELIMITER.length + lineEnding.length)
    if (afterOpen.startsWith(FRONTMATTER_DELIMITER)) {
      return { frontmatter: '', body: afterOpen.slice(FRONTMATTER_DELIMITER.length), lineEnding }
    }

    const closeMarker = `${lineEnding}${FRONTMATTER_DELIMITER}`
    const closeIndex = afterOpen.indexOf(closeMarker)
    if (closeIndex === -1) return noFrontmatter

    return {
      frontmatter: afterOpen.slice(0, closeIndex),
      body: afterOpen.slice(closeIndex + closeMarker.length),
      lineEnding,
    }
  }
}

export function installFixtureFrontmatterEntriesInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const FRONTMATTER_DELIMITER = '---'

  kit.splitFrontmatterEntries = (frontmatter) => {
    const entries: FrontmatterEntry[] = []
    let current: FrontmatterEntry | null = null

    for (const line of frontmatter.split(/\r?\n/)) {
      const match = line.match(/^([^:\n]+):(.*)$/)
      if (match && !line.startsWith(' ')) {
        if (current) entries.push(current)
        current = { key: match[1].trim(), lines: [line] }
      } else if (current) {
        current.lines.push(line)
      } else if (line.trim() !== '') {
        current = { key: '', lines: [line] }
      }
    }

    if (current) entries.push(current)
    return entries
  }

  kit.joinFrontmatterEntries = (entries, lineEnding, body) =>
    `${FRONTMATTER_DELIMITER}${lineEnding}${entries.flatMap((entry) => entry.lines).join(lineEnding)}${lineEnding}${FRONTMATTER_DELIMITER}${body}`
}

export function installFixtureFrontmatterKeysInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const canonicalFrontmatterAliases = new Map<string, string>()
  const canonicalWriteKeys = new Set(kit.config.canonicalWriteKeys)
  for (const [canonicalKey, aliases] of kit.config.frontmatterAliasGroups) {
    for (const alias of aliases) canonicalFrontmatterAliases.set(alias, canonicalKey)
  }

  const normalizeFrontmatterKey = (key: FrontmatterKey) => key
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/\s+/g, '_')

  const canonicalFrontmatterKey = (key: FrontmatterKey) =>
    canonicalFrontmatterAliases.get(normalizeFrontmatterKey(key)) ?? normalizeFrontmatterKey(key)

  kit.canonicalFrontmatterWriteKey = (key) => {
    const canonicalKey = canonicalFrontmatterKey(key)
    return canonicalWriteKeys.has(canonicalKey) ? canonicalKey : key
  }

  kit.frontmatterKeysMatch = (left, right) =>
    canonicalFrontmatterKey(left) === canonicalFrontmatterKey(right)
}

export function installFixtureFrontmatterValuesInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit

  const serializeFrontmatterValue = (value: unknown): string[] => {
    if (Array.isArray(value)) {
      if (value.length === 0) return ['[]']
      return [''].concat(value.map((item) => `  - ${JSON.stringify(String(item))}`))
    }
    if (typeof value === 'boolean' || typeof value === 'number') {
      return [String(value)]
    }
    return [JSON.stringify(String(value ?? ''))]
  }

  kit.frontmatterEntryLines = (writeKey, value) => {
    const entryLines = serializeFrontmatterValue(value)
    return entryLines[0] === ''
      ? [`${writeKey}:`, ...entryLines.slice(1)]
      : [`${writeKey}: ${entryLines[0]}`]
  }
}

export function installFixtureFrontmatterReplaceInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const FRONTMATTER_DELIMITER = '---'

  kit.replaceFrontmatterEntry = (content, key, value) => {
    const { frontmatter, body, lineEnding } = kit.splitFrontmatter(content)
    const writeKey = kit.canonicalFrontmatterWriteKey(key)
    const nextEntryLines = kit.frontmatterEntryLines(writeKey, value)

    if (frontmatter === null) {
      return `${FRONTMATTER_DELIMITER}\n${nextEntryLines.join('\n')}\n${FRONTMATTER_DELIMITER}\n${body}`
    }

    const nextEntries = kit.splitFrontmatterEntries(frontmatter)
      .filter((entry) => entry.key !== '')
      .map((entry) => (kit.frontmatterKeysMatch(entry.key, key) ? { key: writeKey, lines: nextEntryLines } : entry))

    const hasEntry = nextEntries.some((entry) => kit.frontmatterKeysMatch(entry.key, key))
    if (!hasEntry) {
      nextEntries.push({ key: writeKey, lines: nextEntryLines })
    }

    return kit.joinFrontmatterEntries(nextEntries, lineEnding, body)
  }
}

export function installFixtureFrontmatterRemoveInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit

  kit.removeFrontmatterEntry = (content, key) => {
    const { frontmatter, body, lineEnding } = kit.splitFrontmatter(content)
    if (frontmatter === null) return content

    const nextEntries = kit.splitFrontmatterEntries(frontmatter)
      .filter((entry) => entry.key !== '' && !kit.frontmatterKeysMatch(entry.key, key))

    if (nextEntries.length === 0) return body
    return kit.joinFrontmatterEntries(nextEntries, lineEnding, body)
  }

  kit.persistFrontmatterChange = async (notePath, transform) => {
    const updatedContent = transform(await kit.readContent(notePath))
    await kit.postJson('/api/vault/save', { path: notePath, content: updatedContent })
    return updatedContent
  }
}

export function installFixtureCommandArgsInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit

  const readNestedCommandArgs = (commandArgs: FixtureCommandArgs) => {
    const nestedArgs = commandArgs?.args
    return nestedArgs && typeof nestedArgs === 'object'
      ? nestedArgs as Record<string, unknown>
      : null
  }

  kit.readCommandValue = (commandArgs, key, fallback) => {
    const directValue = commandArgs?.[key]
    if (directValue !== undefined) return directValue
    const nestedValue = readNestedCommandArgs(commandArgs)?.[key]
    return nestedValue ?? fallback
  }

  kit.readCommandString = (commandArgs, key, fallback = '') =>
    String(kit.readCommandValue(commandArgs, key, fallback))
}

export function installFixtureVaultRequestsInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit

  kit.readContent = async (notePath) => {
    const data = await kit.readJson(`/api/vault/content?path=${encodeURIComponent(notePath)}`) as { content: string }
    return data.content
  }

  kit.readVaultList = (commandArgs, reload = false) => {
    const resolvedPath = String(commandArgs?.path ?? kit.config.resolvedVaultPath)
    return kit.readJson(
      `/api/vault/list?path=${encodeURIComponent(resolvedPath)}&reload=${reload ? '1' : '0'}`,
    )
  }

  kit.renameNoteRequest = (payload) => kit.postJson('/api/vault/rename', payload)
}

export function installFixtureStateHandlersInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const { config, state } = kit
  const installedAiAgentSet = new Set(config.fixtureInstalledAiAgents)
  const availability = (agentId: string) => ({
    installed: installedAiAgentSet.has(agentId),
    version: installedAiAgentSet.has(agentId) ? 'mock' : null,
  })

  kit.buildStateHandlers = () => ({
    load_vault_list: () => ({
      vaults: [{ label: 'Test Vault', path: config.resolvedVaultPath }],
      active_vault: config.resolvedVaultPath,
      hidden_defaults: [],
    }),
    check_vault_exists: (commandArgs) =>
      kit.readCommandString(commandArgs, 'path') === config.resolvedVaultPath,
    is_git_repo: () => state.gitRepoReady,
    init_git_repo: () => {
      state.gitRepoReady = true
      return null
    },
    get_last_vault_path: () => config.resolvedVaultPath,
    get_default_vault_path: () => config.resolvedVaultPath,
    save_vault_list: () => null,
    save_settings: () => null,
    register_mcp_tools: () => null,
    get_mcp_config_snippet: () => config.mcpConfigSnippet,
    reinit_telemetry: () => null,
    update_menu_state: () => null,
    get_settings: () => ({ ...config.settings }),
    get_ai_agents_status: () =>
      Object.fromEntries(config.aiAgentIds.map((agentId) => [agentId, availability(agentId)])),
  })
}

export function installFixtureReadHandlersInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const { config, readCommandString, readCommandValue } = kit

  const searchVault = (commandArgs: FixtureCommandArgs) => {
    const resolvedPath = readCommandString(
      commandArgs,
      'path',
      readCommandValue(commandArgs, 'vaultPath', config.resolvedVaultPath) as string,
    )
    const query = encodeURIComponent(readCommandString(commandArgs, 'query'))
    const mode = encodeURIComponent(readCommandString(commandArgs, 'mode', 'all'))
    const excludeFrontmatter = readCommandValue(commandArgs, 'excludeFrontmatter') === true
      ? '&exclude_frontmatter=1'
      : ''
    return kit.readJson(
      `/api/vault/search?vault_path=${encodeURIComponent(resolvedPath)}&query=${query}&mode=${mode}${excludeFrontmatter}`,
    )
  }

  kit.buildReadHandlers = () => ({
    list_vault: (commandArgs) => kit.readVaultList(commandArgs),
    reload_vault: (commandArgs) => kit.readVaultList(commandArgs, true),
    list_vault_folders: () => config.fixtureFolders,
    list_views: () => [],
    get_modified_files: () => [],
    detect_renames: () => [],
    reload_vault_entry: (commandArgs) =>
      kit.readJson(`/api/vault/entry?path=${encodeURIComponent(readCommandString(commandArgs, 'path'))}`),
    get_note_content: (commandArgs) => kit.readContent(readCommandString(commandArgs, 'path')),
    validate_note_content: async (commandArgs) =>
      await kit.readContent(readCommandString(commandArgs, 'path')) === readCommandString(commandArgs, 'content'),
    get_all_content: (commandArgs) =>
      kit.readJson(
        `/api/vault/all-content?path=${encodeURIComponent(readCommandString(commandArgs, 'path', config.resolvedVaultPath))}`,
      ),
    search_vault: searchVault,
  })
}

export function installFixtureWriteHandlersInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const { readCommandString, readCommandValue } = kit

  kit.buildWriteHandlers = () => ({
    save_note_content: (commandArgs) =>
      kit.postJson('/api/vault/save', {
        path: readCommandValue(commandArgs, 'path'),
        content: readCommandValue(commandArgs, 'content'),
      }),
    create_note_content: async (commandArgs) => {
      const notePath = readCommandString(commandArgs, 'path')
      const existing = await kit.nativeFetch(`/api/vault/content?path=${encodeURIComponent(notePath)}`)
      if (existing.ok) throw new Error(`File already exists: ${notePath}`)
      return kit.postJson('/api/vault/save', {
        path: notePath,
        content: readCommandValue(commandArgs, 'content'),
      })
    },
    update_frontmatter: (commandArgs) =>
      kit.persistFrontmatterChange(readCommandString(commandArgs, 'path'), (content) =>
        kit.replaceFrontmatterEntry(
          content,
          readCommandString(commandArgs, 'key'),
          readCommandValue(commandArgs, 'value'),
        ),
      ),
    delete_frontmatter_property: (commandArgs) =>
      kit.persistFrontmatterChange(
        readCommandString(commandArgs, 'path'),
        (content) => kit.removeFrontmatterEntry(content, readCommandString(commandArgs, 'key')),
      ),
  })
}

export function installFixtureRenameHandlersInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit
  const { config, readCommandString, readCommandValue } = kit
  const vaultPathOf = (commandArgs: FixtureCommandArgs) =>
    readCommandValue(commandArgs, 'vaultPath', config.resolvedVaultPath)

  kit.buildRenameHandlers = () => ({
    rename_note: (commandArgs) =>
      kit.renameNoteRequest({
        vault_path: vaultPathOf(commandArgs),
        old_path: readCommandValue(commandArgs, 'oldPath'),
        new_title: readCommandValue(commandArgs, 'newTitle'),
        old_title: readCommandValue(commandArgs, 'oldTitle', null),
      }),
    rename_note_filename: (commandArgs) =>
      kit.postJson('/api/vault/rename-filename', {
        vault_path: vaultPathOf(commandArgs),
        old_path: readCommandValue(commandArgs, 'oldPath'),
        new_filename_stem: readCommandValue(commandArgs, 'newFilenameStem'),
      }),
    auto_rename_untitled: async (commandArgs) => {
      const notePath = readCommandString(commandArgs, 'notePath')
      const match = (await kit.readContent(notePath)).match(/^#\s+(.+)$/m)
      if (!match) return null
      return kit.renameNoteRequest({
        vault_path: vaultPathOf(commandArgs),
        old_path: notePath,
        new_title: match[1].trim(),
      })
    },
  })
}

export function installFixtureHandlerOverridesInBrowser(): void {
  const kit = window.__fixtureVaultKit as ReadyKit

  const applyFixtureVaultOverrides = (handlers: MockHandlerMap | null | undefined) => {
    if (!handlers) return handlers
    Object.assign(
      handlers,
      kit.buildStateHandlers(),
      kit.buildReadHandlers(),
      kit.buildWriteHandlers(),
      kit.buildRenameHandlers(),
    )
    return handlers
  }

  let ref = applyFixtureVaultOverrides(window.__mockHandlers as MockHandlerMap | undefined) ?? null

  Object.defineProperty(window, '__mockHandlers', {
    configurable: true,
    set(value) {
      ref = applyFixtureVaultOverrides(value as MockHandlerMap | undefined) ?? null
    },
    get() {
      return applyFixtureVaultOverrides(ref) ?? ref
    },
  })
}

export const FIXTURE_VAULT_BROWSER_SCRIPTS = [
  installFixtureVaultPingStubInBrowser,
  installFixtureFrontmatterSplitInBrowser,
  installFixtureFrontmatterEntriesInBrowser,
  installFixtureFrontmatterKeysInBrowser,
  installFixtureFrontmatterValuesInBrowser,
  installFixtureFrontmatterReplaceInBrowser,
  installFixtureFrontmatterRemoveInBrowser,
  installFixtureCommandArgsInBrowser,
  installFixtureVaultRequestsInBrowser,
  installFixtureStateHandlersInBrowser,
  installFixtureReadHandlersInBrowser,
  installFixtureWriteHandlersInBrowser,
  installFixtureRenameHandlersInBrowser,
  installFixtureHandlerOverridesInBrowser,
] as const
