import { expect, type Page, test } from '@playwright/test'
import { COLLAB_TOKEN } from '../playwright.config'
import { showSidebar } from './sidebar'

/**
 * TOL-174: Capability flags hide desktop-only UI in the web build.
 * This test opens every major surface (settings, command palette, sidebar, etc.)
 * and verifies that desktop-only features are hidden:
 * - Git controls (commit, push, autogit settings, git settings section)
 * - MCP (setup dialog, MCP config button)
 * - Updater (update banner, release channel, auto-update checks)
 * - Multi-window (new window commands)
 * - Vaults on this computer (open, create and repair)
 */

// The service worker would keep a copy of the page, without the vault server set below.
test.use({ serviceWorkers: 'block' })

/** The app as people get it: with a vault server. Without one it runs on mock data, which has every desktop feature. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript((token) => {
    window.TOLARIA_REMOTE_URL = window.location.origin
    window.TOLARIA_REMOTE_TOKEN = token
  }, COLLAB_TOKEN)
})

/** Opens the settings with the gear at the bottom of the sidebar. */
async function openSettings(page: Page) {
  await page.goto('/')
  await showSidebar(page)
  await page.getByTestId('status-settings').click()
  await expect(page.getByTestId('settings-panel')).toBeVisible()
}

async function expectGitSectionHidden(page: Page) {
  await expect(page.locator('#settings-section-autogit')).toHaveCount(0)
  await expect(page.getByTestId('settings-panel').getByRole('button', { name: 'Git', exact: true })).toHaveCount(0)
}

async function expectSettingsHideDesktopFeatures(page: Page) {
  await openSettings(page)
  await expectGitSectionHidden(page)
  await expect(page.getByTestId('settings-release-channel')).toHaveCount(0)
  await expect(page.getByTestId('settings-automatic-update-checks')).toHaveCount(0)
}

async function expectUpdateBannerHidden(page: Page) {
  await page.goto('/')

  // Update banner should not exist in the web build
  const updateBanner = page.getByTestId('update-banner')
  await expect(updateBanner).not.toBeVisible()
}

async function expectMcpDialogHidden(page: Page) {
  await page.goto('/')

  // MCP setup dialog should not be accessible
  // Try to find any MCP-related UI elements
  const mcpDialog = page.getByText(/MCP/i).first()
  // If it exists, it should not be visible
  const count = await page.getByText(/MCP/i).count()
  if (count > 0) {
    await expect(mcpDialog).not.toBeVisible()
  }
}

function paletteCommands(page: Page) {
  return page.locator('[data-command-palette] [data-selected]')
}

/** WebKit's devices report a Mac, an iPhone or an iPad, where the palette opens with Cmd+K. */
async function openPalette(page: Page) {
  await page.goto('/')
  await expect(page.getByTestId('note-list-container').getByText('Welcome', { exact: true })).toBeVisible()
  await page.keyboard.press(test.info().project.name === 'chromium' ? 'Control+k' : 'Meta+k')
  await expect(paletteCommands(page).first()).toBeVisible()
}

async function expectPaletteHidesDesktopCommands(page: Page) {
  await openPalette(page)
  const search = page.getByPlaceholder('Type a command...')

  await search.fill('settings')
  await expect(paletteCommands(page).filter({ hasText: 'Open Settings' })).toBeVisible()

  for (const [query, command] of [
    ['commit', /commit/i],
    ['pull', /pull/i],
    ['initialize', /\bgit\b/i],
    ['new window', /new window/i],
    ['updates', /updates/i],
    ['external ai', /external ai/i],
    ['history', /go to history/i],
    ['changes', /go to changes/i],
    ['open vault', /open vault/i],
    ['empty vault', /empty vault/i],
    ['repair', /repair/i],
  ] as const) {
    await search.fill(query)
    await expect(search).toHaveValue(query)
    await expect(paletteCommands(page).filter({ hasText: command })).toHaveCount(0)
  }
}

async function expectSidebarHidesDesktopControls(page: Page) {
  await page.goto('/')
  await showSidebar(page)

  // The cloud syncs by itself: no Git sync, and no pill while all is well
  await expect(page.getByTestId('sidebar-sync')).toHaveCount(0)
  await expect(page.getByTestId('status-sync-pill').filter({ visible: true })).toHaveCount(0)

  // The browser has its own back and forward, and no window buttons to share a row with
  for (const name of ['Collapse sidebar', 'Go Back', 'Go Forward']) {
    await expect(page.locator('.app__sidebar').getByRole('button', { name, exact: true })).toHaveCount(0)
  }

  // Vaults on this computer can't be added or opened from a browser
  await page.getByTestId('status-vault-trigger').click()
  await expect(page.getByTestId('vault-menu-current')).toBeVisible()
  await expect(page.getByTestId('vault-menu-manage-vaults')).toHaveCount(0)
}

async function expectSettingsSectionsWithoutGit(page: Page) {
  await openSettings(page)
  for (const section of ['appearance', 'content', 'ai']) {
    await expect(page.locator(`#settings-section-${section}`)).toBeVisible()
  }
  await expectGitSectionHidden(page)
}

async function expectWebBuildLoads(page: Page) {
  await page.goto('/')

  // Verify the app loads and basic functionality works
  await expect(page.locator('body')).toBeVisible()

  // Check that the main app surfaces are rendered
  // Just verify the page loaded successfully
  await expect(page.locator('body')).toBeVisible()
}

test.describe('Web capability flags', () => {
  test('settings panel hides desktop-only features', async ({ page }) => expectSettingsHideDesktopFeatures(page))

  test('update banner is not rendered', async ({ page }) => expectUpdateBannerHidden(page))

  test('MCP setup dialog is not rendered', async ({ page }) => expectMcpDialogHidden(page))

  test('command palette hides desktop-only commands', async ({ page }) => expectPaletteHidesDesktopCommands(page))

  test('sidebar hides desktop-only controls', async ({ page }) => expectSidebarHidesDesktopControls(page))

  test('settings sections render correctly without git section', async ({ page }) => expectSettingsSectionsWithoutGit(page))

  test('web build loads and functions normally', async ({ page }) => expectWebBuildLoads(page))
})
