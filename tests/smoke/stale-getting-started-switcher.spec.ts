import { test, expect, type Page } from '@playwright/test'

interface StaleStarterPaths {
  gettingStartedPath: string
  personalVaultPath: string
  workVaultPath: string
}

function buildPaths(): StaleStarterPaths {
  return {
    gettingStartedPath: '/Users/mock/Documents/Getting Started',
    personalVaultPath: '/Users/mock/Personal',
    workVaultPath: '/Users/mock/Work',
  }
}

type StaleStarterEntry = Record<string, unknown>

interface StaleStarterMockData extends StaleStarterPaths {
  entriesByVault: Array<[string, StaleStarterEntry[]]>
  contentByPath: Array<[string, string]>
}

function buildHomeEntry(vaultPath: string, filename: string, title: string): StaleStarterEntry {
  return {
    path: `${vaultPath}/${filename}`,
    filename,
    title,
    isA: 'Note',
    aliases: [],
    belongsTo: [],
    relatedTo: [],
    status: null,
    archived: false,
    modifiedAt: 1700000000,
    createdAt: null,
    fileSize: 256,
    snippet: `${title} snippet`,
    wordCount: 12,
    relationships: {},
    outgoingLinks: [],
    properties: {},
    template: null,
    sort: null,
  }
}

function buildStaleStarterMockData(): StaleStarterMockData {
  const paths = buildPaths()
  return {
    ...paths,
    entriesByVault: [
      [paths.workVaultPath, [buildHomeEntry(paths.workVaultPath, 'work-home.md', 'Work Home')]],
      [paths.personalVaultPath, [buildHomeEntry(paths.personalVaultPath, 'personal-home.md', 'Personal Home')]],
    ],
    contentByPath: [
      [`${paths.workVaultPath}/work-home.md`, '# Work Home\n\nWork Home snippet'],
      [`${paths.personalVaultPath}/personal-home.md`, '# Personal Home\n\nPersonal Home snippet'],
    ],
  }
}

function installStaleStarterHandlersInBrowser(data: StaleStarterMockData) {
  localStorage.clear()
  localStorage.setItem('tolaria:claude-code-onboarding-dismissed', '1')

  const entriesByVault = new Map(data.entriesByVault)
  const contentByPath = new Map(data.contentByPath)
  const existingVaults = [data.workVaultPath, data.personalVaultPath]
  let ref: Record<string, unknown> | null = null

  Object.defineProperty(window, '__mockHandlers', {
    configurable: true,
    set(value) {
      ref = value as Record<string, unknown>
      ref.load_vault_list = () => ({
        vaults: [
          { label: 'Getting Started', path: data.gettingStartedPath },
          { label: 'Work Vault', path: data.workVaultPath },
          { label: 'Personal Vault', path: data.personalVaultPath },
        ],
        active_vault: data.workVaultPath,
        hidden_defaults: [],
      })
      ref.get_default_vault_path = () => data.gettingStartedPath
      ref.check_vault_exists = (args: { path?: string }) => existingVaults.includes(args?.path as string)
      ref.list_vault = (args: { path?: string }) => structuredClone(entriesByVault.get(args?.path as string) ?? [])
      ref.list_vault_folders = () => []
      ref.list_views = () => []
      ref.get_all_content = () => Object.fromEntries(contentByPath)
      ref.get_note_content = (args: { path?: string }) => contentByPath.get(args?.path as string) ?? ''
      ref.get_modified_files = () => []
      ref.get_file_history = () => []
    },
    get() {
      return ref
    },
  })
}

async function installStaleStarterMocks(page: Page) {
  await page.addInitScript(installStaleStarterHandlersInBrowser, buildStaleStarterMockData())
}

test('stale persisted Getting Started entries stay hidden when the starter path is missing @smoke', async ({ page }) => {
  await installStaleStarterMocks(page)

  await page.goto('/', { waitUntil: 'domcontentloaded' })

  const trigger = page.getByTestId('status-vault-trigger')
  await expect(trigger).toContainText('Work Vault')

  await trigger.focus()
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page.getByTestId('vault-menu-item-Getting Started')).toHaveCount(0)
  await expect(page.getByTestId('vault-menu-item-Work Vault')).toBeVisible()
  await expect(page.getByTestId('vault-menu-item-Personal Vault')).toBeVisible()
})
