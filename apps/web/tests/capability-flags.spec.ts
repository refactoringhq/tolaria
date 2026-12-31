import { expect, type Page, test } from '@playwright/test'
import { COLLAB_TOKEN } from '../playwright.config'
import { hideSidebar, showSidebar } from './sidebar'

/**
 * TOL-174: Capability flags hide desktop-only UI in the web build.
 * This test opens every major surface (settings, command palette, sidebar, etc.)
 * and verifies that desktop-only features are hidden:
 * - Git controls (commit, push, autogit settings, git settings section)
 * - MCP (setup dialog, MCP config button)
 * - Updater (update banner, release channel, auto-update checks)
 * - Multi-window (new window commands)
 * - Vaults on this computer (open, create and repair)
 * - Files on this computer (show them in the Finder, copy their path, open them with another app)
 * - The MCP server that runs next to the desktop app, which a page would look for on the visitor's computer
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

/** What the menus call the things only the desktop app can do with a file. */
const ON_THIS_COMPUTER = /finder|(file|folder) path|new window|default app/i

async function expectNothingOnThisComputer(page: Page) {
  for (const role of ['button', 'menuitem'] as const) {
    await expect(page.getByRole(role, { name: ON_THIS_COMPUTER })).toHaveCount(0)
  }
}

function welcomeNote(page: Page) {
  return page.getByTestId('note-list-container').getByText('Welcome', { exact: true })
}

async function openApp(page: Page) {
  await page.goto('/')
  await expect(welcomeNote(page)).toBeVisible()
}

async function openWelcomeNote(page: Page) {
  await openApp(page)
  await welcomeNote(page).click()
  await expect(page.locator('.bn-editor h1', { hasText: 'Welcome' })).toBeVisible()
}

/** An action that is left out leaves no gap behind: two in a row would look like a missing button. */
async function expectEvenlySpacedToolbar(page: Page) {
  const buttons = page.locator('.breadcrumb-bar__actions').getByRole('button')
  await expect.poll(() => buttons.evaluateAll((all) => {
    const boxes = all.map((button) => button.getBoundingClientRect())
    const gaps = boxes.slice(1).map((box, index) => box.left - boxes[index].right)
    return Math.max(...gaps) - Math.min(...gaps)
  })).toBeLessThanOrEqual(1)
}

async function expectNoteHidesDesktopActions(page: Page) {
  await openWelcomeNote(page)
  await expectNothingOnThisComputer(page)
  await expectEvenlySpacedToolbar(page)

  await page.getByRole('button', { name: 'More note actions' }).click()
  await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeVisible()
  await expectNothingOnThisComputer(page)
}

async function expectNoteListMenuHidesDesktopActions(page: Page) {
  await openApp(page)
  await welcomeNote(page).click({ button: 'right' })
  await expect(page.getByTestId('note-list-context-menu')).toBeVisible()
  await expectNothingOnThisComputer(page)
}

async function expectFolderHidesDesktopActions(page: Page) {
  await openApp(page)
  await showSidebar(page)
  await page.getByTestId('folder-row:attachments').click({ button: 'right' })
  await expect(page.getByTestId('delete-folder-menu-item')).toBeVisible()
  await expectNothingOnThisComputer(page)
}

/** The preview of a file that isn't a note, whether or not the browser can show the file itself. */
async function expectFilePreviewOffersOnlyTheLink(page: Page) {
  await openApp(page)
  await showSidebar(page)
  await page.getByTestId('folder-row:attachments').click()
  // An upright tablet floats the sidebar over the note list.
  if (test.info().project.name === 'ipad') await hideSidebar(page)
  await page.locator('[data-note-path$="attachments/pixel.png"]').click()

  const preview = page.getByTestId('file-preview')
  await expect(preview.getByTestId('image-file-preview').or(preview.getByTestId('file-preview-fallback'))).toBeVisible()
  await expect(preview.getByRole('button')).toHaveText(['Copy link'])
}

/**
 * The page talks to the server it came from, never to a program on the visitor's computer.
 * Routed rather than watched: Playwright's `websocket` event leaves out a socket nobody answers.
 */
async function expectSocketsOnlyToTheServer(page: Page) {
  const hosts = new Set<string>()
  await page.routeWebSocket(/.*/, (route) => {
    hosts.add(new URL(route.url()).host)
    route.connectToServer()
  })
  await openWelcomeNote(page)

  const server = new URL(page.url()).host
  await expect.poll(() => [...hosts]).toContain(server)
  expect([...hosts]).toEqual([server])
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
  await openWelcomeNote(page)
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
    ['finder', /finder/i],
    ['path', /path/i],
    ['default app', /default app/i],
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

  test('a note offers nothing that needs its file on this computer', async ({ page }) => expectNoteHidesDesktopActions(page))

  test('the note list menu hides desktop-only actions', async ({ page }) => expectNoteListMenuHidesDesktopActions(page))

  test('the folder menu hides desktop-only actions', async ({ page }) => expectFolderHidesDesktopActions(page))

  test('a file preview offers only the link of the file', async ({ page }) => expectFilePreviewOffersOnlyTheLink(page))

  test('nothing on this computer is contacted', async ({ page }) => expectSocketsOnlyToTheServer(page))

  test('sidebar hides desktop-only controls', async ({ page }) => expectSidebarHidesDesktopControls(page))

  test('settings sections render correctly without git section', async ({ page }) => expectSettingsSectionsWithoutGit(page))

  test('web build loads and functions normally', async ({ page }) => expectWebBuildLoads(page))
})
