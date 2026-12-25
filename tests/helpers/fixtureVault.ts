import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, type Page } from '@playwright/test'
import type { FolderNode } from '../../src/types'
import {
  FIXTURE_VAULT_BROWSER_SCRIPTS,
  installFixtureVaultKitInBrowser,
  type FixtureVaultBrowserConfig,
} from './fixtureVaultBrowserKit'
import { installFixtureVaultDesktopBridgeInBrowser } from './fixtureVaultDesktopBridge'

const FIXTURE_VAULT = path.resolve('tests/fixtures/test-vault')
const FIXTURE_VAULT_REMOVE_RETRIES = 10
const FIXTURE_VAULT_REMOVE_RETRY_DELAY_MS = 100
const CLAUDE_CODE_ONBOARDING_DISMISSED_KEY = 'tolaria:claude-code-onboarding-dismissed'
const FRONTMATTER_ALIAS_GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['aliases', ['aliases']],
  ['color', ['color']],
  ['status', ['status']],
  ['template', ['template']],
  ['title', ['title']],
  ['type', ['type', 'is_a', 'is a']],
  ['view', ['view']],
  ['visible', ['visible']],
  ['_archived', ['_archived', 'archived']],
  ['_favorite', ['_favorite']],
  ['_favorite_index', ['_favorite_index']],
  ['_icon', ['_icon', 'icon']],
  ['_list_properties_display', ['_list_properties_display']],
  ['_organized', ['_organized']],
  ['_order', ['_order', 'order']],
  ['_sidebar_label', ['_sidebar_label', 'sidebar_label', 'sidebar label']],
  ['_sort', ['_sort', 'sort']],
  ['_width', ['_width', 'width']],
  ['belongs_to', ['belongs_to', 'belongs to']],
  ['related_to', ['related_to', 'related to']],
]
const CANONICAL_WRITE_KEYS = [
  'type',
  '_archived',
  '_favorite',
  '_favorite_index',
  '_icon',
  '_list_properties_display',
  '_organized',
  '_order',
  '_sidebar_label',
  '_sort',
  '_width',
] as const
const FIXTURE_MCP_CONFIG = {
  mcpServers: {
    tolaria: {
      type: 'stdio',
      command: 'node',
      args: ['/fixture/Tolaria/mcp-server/index.js'],
      env: {
        WS_UI_PORT: '9711',
      },
    },
  },
}
const FIXTURE_SETTINGS = {
  auto_pull_interval_minutes: 5,
  telemetry_consent: false,
  crash_reporting_enabled: null,
  analytics_enabled: null,
  anonymous_id: null,
  release_channel: null,
}
const FIXTURE_AI_AGENT_IDS = ['claude_code', 'codex', 'copilot', 'opencode', 'pi', 'antigravity', 'kiro', 'hermes'] as const

interface FixtureVaultConfigArgs {
  vaultPath: string
  isGitRepo: boolean
  folders: FolderNode[]
  installedAiAgents: string[]
}

interface FixtureVaultPageArgs extends FixtureVaultConfigArgs {
  page: Page
}

interface FixturePageArgs {
  page: Page
}

interface FixtureVaultOptions {
  isGitRepo?: boolean
  expectedReadyTitle?: string
  folders?: FolderNode[]
  installedAiAgents?: string[]
}

interface CopyDirArgs {
  src: string
  dest: string
}

interface RemoveFixtureVaultArgs {
  tempVaultDir: string
}

function copyDirSync({ src, dest }: CopyDirArgs): void {
  fs.mkdirSync(dest, { recursive: true })
  for (const item of fs.readdirSync(src, { withFileTypes: true })) {
    const sourcePath = path.join(src, item.name)
    const destinationPath = path.join(dest, item.name)
    if (item.isDirectory()) {
      copyDirSync({ src: sourcePath, dest: destinationPath })
      continue
    }
    fs.copyFileSync(sourcePath, destinationPath)
  }
}

export function createFixtureVaultCopy(): string {
  const tempVaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laputa-test-vault-'))
  copyDirSync({ src: FIXTURE_VAULT, dest: tempVaultDir })
  return tempVaultDir
}

function removeFixtureVaultDirectory({ tempVaultDir }: RemoveFixtureVaultArgs): void {
  fs.rmSync(tempVaultDir, {
    recursive: true,
    force: true,
    maxRetries: FIXTURE_VAULT_REMOVE_RETRIES,
    retryDelay: FIXTURE_VAULT_REMOVE_RETRY_DELAY_MS,
  })
}

export function removeFixtureVaultCopy(tempVaultDir: string | null | undefined): void {
  if (!tempVaultDir) return
  removeFixtureVaultDirectory({ tempVaultDir })
}

function buildFixtureVaultBrowserConfig({ vaultPath, isGitRepo, folders, installedAiAgents }: FixtureVaultConfigArgs): FixtureVaultBrowserConfig {
  return {
    dismissedKey: CLAUDE_CODE_ONBOARDING_DISMISSED_KEY,
    fixtureFolders: folders,
    fixtureInstalledAiAgents: installedAiAgents,
    initialIsGitRepo: isGitRepo,
    resolvedVaultPath: vaultPath,
    frontmatterAliasGroups: FRONTMATTER_ALIAS_GROUPS.map(([canonicalKey, aliases]) => [canonicalKey, [...aliases]]),
    canonicalWriteKeys: [...CANONICAL_WRITE_KEYS],
    mcpConfigSnippet: JSON.stringify(FIXTURE_MCP_CONFIG, null, 2),
    settings: { ...FIXTURE_SETTINGS },
    aiAgentIds: [...FIXTURE_AI_AGENT_IDS],
  }
}

async function installFixtureVaultInitScript({ page, ...configArgs }: FixtureVaultPageArgs): Promise<void> {
  await page.addInitScript(installFixtureVaultKitInBrowser, buildFixtureVaultBrowserConfig(configArgs))
  for (const script of FIXTURE_VAULT_BROWSER_SCRIPTS) {
    await page.addInitScript(script)
  }
}

async function waitForFixtureVaultReady({ page, expectedTitle }: FixturePageArgs & { expectedTitle: string }): Promise<void> {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(window.__mockHandlers?.list_vault))
  // Booting is bounded by the caller's budget (the test, or a boot fixture with a budget of
  // its own), not a fixed timeout that a loaded runner can outlast (TOL-575).
  await page.locator('[data-testid="note-list-container"]').waitFor({ timeout: 0 })
  await expect(page.getByText(expectedTitle, { exact: true }).first()).toBeVisible({ timeout: 0 })
}

export async function openFixtureVault(
  page: Page,
  vaultPath: string,
  options: FixtureVaultOptions = {},
): Promise<void> {
  await installFixtureVaultInitScript({
    page,
    vaultPath,
    isGitRepo: options.isGitRepo ?? true,
    folders: options.folders ?? [],
    installedAiAgents: options.installedAiAgents ?? [],
  })
  await waitForFixtureVaultReady({
    page,
    expectedTitle: options.expectedReadyTitle ?? 'Alpha Project',
  })
}

async function installFixtureVaultDesktopBridge({ page }: FixturePageArgs): Promise<void> {
  await page.evaluate(installFixtureVaultDesktopBridgeInBrowser)

  await page.waitForFunction(() => Boolean(window.__TAURI_INTERNALS__))
}

/**
 * Browser harness for desktop command-routing tests.
 *
 * This stubs the Tauri invoke bridge inside Playwright so tests can exercise
 * renderer shortcut dispatch and desktop menu-command dispatch without a native
 * shell. It is deterministic, but it is not a substitute for real native QA.
 */
export async function openFixtureVaultDesktopHarness(
  page: Page,
  vaultPath: string,
  options: FixtureVaultOptions = {},
): Promise<void> {
  await openFixtureVault(page, vaultPath, options)
  await installFixtureVaultDesktopBridge({ page })
}

export const openFixtureVaultTauri = openFixtureVaultDesktopHarness
