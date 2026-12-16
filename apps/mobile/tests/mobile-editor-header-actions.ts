import { expect, type Page } from '@playwright/test'

// Phones keep the raw editor and Star in the editor's More actions menu; tablets keep header buttons.
const phoneMaxWidth = 600

function isPhoneViewport(page: Page) {
  return (page.viewportSize()?.width ?? Number.POSITIVE_INFINITY) < phoneMaxWidth
}

async function runPhoneNoteMenuAction(page: Page, testID: string) {
  await page.getByTestId('editor-more-action').click()
  await expect(page.getByTestId('workspace-action-sheet-moreActions')).toBeVisible()
  await page.getByTestId(testID).click()
  await expect(page.getByTestId('workspace-action-sheet')).toBeHidden()
}

export async function toggleEditorRawMode(page: Page) {
  if (!isPhoneViewport(page)) return page.getByTestId('editor-source-action').click()
  return runPhoneNoteMenuAction(page, 'workspace-action-toggle-raw-editor')
}

export async function addOpenNoteToFavorites(page: Page) {
  if (!isPhoneViewport(page)) {
    await page.getByTestId('editor-favorite-action').click()
    await expect(page.getByTestId('editor-favorite-action')).toHaveAccessibleName('Remove from Favorites')
    return
  }
  await runPhoneNoteMenuAction(page, 'workspace-action-toggle-favorite')
  await page.getByTestId('editor-more-action').click()
  await expect(page.getByTestId('workspace-action-toggle-favorite')).toHaveAccessibleName('Remove from Favorites')
  await page.getByTestId('workspace-action-sheet-toolbar').getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByTestId('workspace-action-sheet')).toBeHidden()
}
