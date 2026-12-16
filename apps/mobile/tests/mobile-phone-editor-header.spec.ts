import { expect, test, type Page } from '@playwright/test'
import { openPhoneProperties, phoneBack } from './mobile-panel-navigation'

const noteUrl = '/?source=fixture&phoneState=editor'

async function headerControls(page: Page) {
  return page.getByTestId('editor-toolbar').locator('[data-testid]').evaluateAll(elements =>
    elements.map(element => element.getAttribute('data-testid')).filter(id => id !== 'editor-toolbar-title' && !id?.startsWith('phosphor-')),
  )
}

async function openMoreActions(page: Page) {
  await page.getByTestId('editor-more-action').click()
  await expect(page.getByTestId('workspace-action-sheet-moreActions')).toBeVisible()
}

test.describe('phone editor header', () => {
  test('shows the note-list button, title, Properties button and More menu only', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'The four-item header is phone-only.')
    await page.goto(noteUrl)
    await expect(page.getByTestId('editor-toolbar-title')).toBeInViewport({ ratio: 1 })
    expect(await headerControls(page)).toEqual([
      'editor-note-list-action',
      'editor-filename-action',
      'editor-properties-action',
      'editor-more-action',
    ])
    await expect(page.getByTestId('editor-note-list-action')).toHaveAccessibleName('Back to notes')
    await expect(page.getByTestId('editor-properties-action')).toHaveAccessibleName('Open the properties panel')
    const more = await page.getByTestId('editor-more-action').boundingBox()
    for (const id of ['editor-properties-action', 'editor-note-list-action']) {
      const box = await page.getByTestId(id).boundingBox()
      expect({ height: box?.height, width: box?.width }).toEqual({ height: more?.height, width: more?.width })
    }
  })

  test('stars the note and toggles the raw editor from the More menu', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'The phone More menu owns Star and the raw editor.')
    await page.goto(noteUrl)
    await openMoreActions(page)
    const star = page.getByTestId('workspace-action-toggle-favorite')
    const starLabel = await star.getAttribute('aria-label')
    await star.click()
    await openMoreActions(page)
    await expect(star).not.toHaveAccessibleName(starLabel ?? '')
    await expect(page.getByTestId('workspace-action-toggle-raw-editor')).toHaveAccessibleName('Open the raw editor')
    await page.getByTestId('workspace-action-toggle-raw-editor').click()
    await expect(page.getByTestId('editor-markdown-input')).toBeVisible()
    await openMoreActions(page)
    await expect(page.getByTestId('workspace-action-toggle-raw-editor')).toHaveAccessibleName('Return to the editor')
    await page.getByTestId('workspace-action-toggle-raw-editor').click()
    await openMoreActions(page)
    await expect(page.getByTestId('workspace-action-toggle-raw-editor')).toHaveAccessibleName('Open the raw editor')
  })

  test('opens Properties and the note list from the header and by swipe', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'The header sidebar buttons are phone-only.')
    await page.goto(noteUrl)
    await page.getByTestId('editor-properties-action').click()
    await expect(page.getByTestId('phone-properties-screen')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('property-row-type')).toBeVisible()
    await phoneBack(page)
    await page.getByTestId('editor-note-list-action').click()
    await expect(page.getByTestId('note-list-toolbar-title')).toBeInViewport({ ratio: 1 })
    await page.locator('[data-testid^="note-row-"]').first().click()
    await expect(page.getByTestId('editor-toolbar-title')).toBeInViewport({ ratio: 1 })
    await openPhoneProperties(page)
    await phoneBack(page)
    await phoneBack(page)
  })

  test('keeps the tablet editor header buttons', async ({ page }, info) => {
    test.skip(info.project.name !== 'tablet-landscape', 'Tablet header parity is checked in landscape.')
    await page.goto('/')
    for (const id of ['editor-favorite-action', 'editor-source-action', 'editor-more-action'])
      await expect(page.getByTestId(id)).toBeVisible()
    await expect(page.getByTestId('editor-note-list-action')).toHaveCount(0)
    await expect(page.getByTestId('editor-properties-action')).toHaveCount(0)
    await page.getByTestId('editor-more-action').click()
    await expect(page.getByTestId('workspace-action-toggle-raw-editor')).toHaveCount(0)
  })
})
