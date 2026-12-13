import fs from 'node:fs'
import path from 'node:path'
import { test, expect } from '@playwright/test'
import {
  createFixtureVaultCopy,
  openFixtureVaultDesktopHarness,
  removeFixtureVaultCopy,
} from '../helpers/fixtureVault'
import { executeCommand, openCommandPalette } from './helpers'

let tempVaultDir: string

/** Vault-relative paths of every untitled note, in the root folder or any subfolder. */
function untitledNotePaths(): string[] {
  return fs.globSync('**/untitled-note-*.md', { cwd: tempVaultDir }).map((notePath) => notePath.split(path.sep).join('/'))
}

function untitledNotesIn(folder: string): string[] {
  return untitledNotePaths()
    .filter((notePath) => path.posix.dirname(notePath) === folder)
    .map((notePath) => path.posix.basename(notePath))
}

function untitledNotesInProject(): string[] {
  return untitledNotesIn('project')
}

test.beforeEach(async ({ page }) => {
  tempVaultDir = createFixtureVaultCopy()
  await openFixtureVaultDesktopHarness(page, tempVaultDir, {
    folders: [{ children: [], name: 'project', path: 'project' }],
  })
  await expect(page.getByTestId('folder-row:project')).toBeVisible({ timeout: 5_000 })
})

test.afterEach(() => {
  removeFixtureVaultCopy(tempVaultDir)
})

test('creates new notes inside the targeted folder @smoke', async ({ page }) => {
  await page.getByTestId('folder-row:project').click({ button: 'right' })
  await page.getByTestId('create-note-in-folder-menu-item').click()

  await expect.poll(untitledNotesInProject, { timeout: 5_000 }).toHaveLength(1)

  await page.getByTestId('folder-row:project').click()
  await openCommandPalette(page)
  await executeCommand(page, 'Create New Note in Current Folder')

  await expect.poll(untitledNotesInProject, { timeout: 5_000 }).toHaveLength(2)
  for (const filename of untitledNotesInProject()) {
    expect(fs.readFileSync(path.join(tempVaultDir, 'project', filename), 'utf8')).toContain('type: Note')
  }
})

test('the New Note shortcut creates the note inside the selected sidebar folder @smoke', async ({ page }) => {
  await page.getByTestId('folder-row:project').click()
  await page.keyboard.press('ControlOrMeta+n')

  await expect.poll(untitledNotesInProject, { timeout: 5_000 }).toHaveLength(1)
  expect(untitledNotesIn('.')).toHaveLength(0)
})
