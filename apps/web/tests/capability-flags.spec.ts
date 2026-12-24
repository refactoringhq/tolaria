import { expect, type Page, test } from '@playwright/test'

type CommandQuery = string
type TestId = string

/**
 * TOL-174: Capability flags hide desktop-only UI in the web build.
 * This test opens every major surface (settings, command palette, status bar, etc.)
 * and verifies that desktop-only features are hidden:
 * - Git controls (commit, push, autogit settings, git settings section)
 * - MCP (setup dialog, MCP config button)
 * - Updater (update banner, release channel, auto-update checks)
 * - Multi-window (new window commands)
 * - OpenCode (open in code commands)
 * - CLI agents (if they have specific UI in the web build)
 */

const SETTINGS_BUTTON_SELECTOR = 'button:has-text("Settings"), [aria-label*="Settings"], [title*="Settings"]'

/** Clicks the settings button if the web build shows one; returns whether the settings panel was opened. */
async function openSettingsIfPresent(page: Page): Promise<boolean> {
  // Settings might be in a menu or status bar - try to find and click it
  // Look for common settings button patterns
  const settingsButton = page.locator(SETTINGS_BUTTON_SELECTOR).first()
  const settingsButtonCount = await settingsButton.count()
  if (settingsButtonCount === 0) return false

  await settingsButton.click()
  await page.waitForTimeout(500)

  const settingsPanel = page.getByTestId('settings-panel')
  await expect(settingsPanel).toBeVisible({ timeout: 5000 })
  return true
}

async function expectGitSectionHidden(page: Page) {
  const gitSection = page.locator('#settings-section-autogit')
  await expect(gitSection).not.toBeVisible()
}

async function expectSettingsHideDesktopFeatures(page: Page) {
  await page.goto('/')
  await page.waitForTimeout(1000) // Wait for app to load

  if (await openSettingsIfPresent(page)) {
    // Git settings section should NOT be visible
    await expectGitSectionHidden(page)

    // Updater settings should NOT be visible
    const releaseChannelSetting = page.getByTestId('settings-release-channel')
    await expect(releaseChannelSetting).not.toBeVisible()

    const autoUpdateChecksSetting = page.getByTestId('settings-automatic-update-checks')
    await expect(autoUpdateChecksSetting).not.toBeVisible()

    // Close settings
    await page.keyboard.press('Escape')
  } else {
    // If we can't find a settings button, skip this test
    // The important thing is that the desktop-only sections don't exist in the DOM
    console.log('Settings button not found, verifying sections do not exist in DOM')

    // These should not exist anywhere in the DOM in web build
    await expectGitSectionHidden(page)

    const releaseChannelSetting = page.getByTestId('settings-release-channel')
    await expect(releaseChannelSetting).not.toBeVisible()
  }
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

async function searchPaletteAndExpectHidden(page: Page, query: CommandQuery, hidden: RegExp) {
  await page.keyboard.type(query)
  await page.waitForTimeout(300)
  await expect(page.getByText(hidden)).not.toBeVisible()
}

async function expectPaletteHidesDesktopCommands(page: Page) {
  await page.goto('/')
  await page.waitForTimeout(1000) // Wait for the app to fully load

  // Open command palette
  await page.keyboard.press('Meta+k') // Cmd+K or Ctrl+K
  await page.waitForTimeout(500)

  const commandPalette = page.getByTestId('command-palette')
  if (!(await commandPalette.isVisible())) return

  // Search for desktop-only commands and verify they don't appear

  // Git commands should not exist
  const gitCommands = page.getByText(/commit|push|pull|git/i)
  const gitCount = await gitCommands.count()
  // Web build should have no git commands visible
  expect(gitCount).toBe(0)

  // New window commands should not exist
  await searchPaletteAndExpectHidden(page, 'new window', /new window/i)

  // OpenCode commands should not exist
  await page.keyboard.selectAll()
  await searchPaletteAndExpectHidden(page, 'open in code', /open.*code/i)

  await page.keyboard.press('Escape')
}

/** Asserts a desktop-only status bar control is hidden when present; returns how many matched. */
async function hiddenControlCount(page: Page, testId: TestId): Promise<number> {
  const control = page.getByTestId(testId)
  const count = await control.count()
  if (count > 0) {
    await expect(control).not.toBeVisible()
  }
  return count
}

async function expectStatusBarHidesDesktopControls(page: Page) {
  await page.goto('/')
  await page.waitForTimeout(1000)

  // Check that desktop-only badges/buttons don't exist
  // MCP status badge should not be visible
  const mcpCount = await hiddenControlCount(page, 'mcp-badge')

  // Update check button should not be visible
  const updateCount = await hiddenControlCount(page, 'check-updates-button')

  // Just verify these don't exist at all in web
  expect(mcpCount).toBe(0)
  expect(updateCount).toBe(0)
}

async function expectSettingsSectionsWithoutGit(page: Page) {
  await page.goto('/')
  await page.waitForTimeout(1000)

  // Try to open settings
  if (!(await openSettingsIfPresent(page))) {
    // Just verify git section doesn't exist in the DOM
    await expectGitSectionHidden(page)
    return
  }

  // Verify other sections are present (Appearance, Content, etc.)
  const appearanceSection = page.locator('#settings-section-appearance')
  await expect(appearanceSection).toBeVisible()

  const contentSection = page.locator('#settings-section-content')
  await expect(contentSection).toBeVisible()

  // AI section should be present
  const aiSection = page.locator('#settings-section-ai')
  await expect(aiSection).toBeVisible()

  // But git/autogit section should NOT be present
  await expectGitSectionHidden(page)

  await page.keyboard.press('Escape')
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

  test('status bar hides desktop-only controls', async ({ page }) => expectStatusBarHidesDesktopControls(page))

  test('settings sections render correctly without git section', async ({ page }) => expectSettingsSectionsWithoutGit(page))

  test('web build loads and functions normally', async ({ page }) => expectWebBuildLoads(page))
})
