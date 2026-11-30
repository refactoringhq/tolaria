import { expect, test } from '@playwright/test'

test('@smoke a pinned saved view moves to the header slot and can be unpinned', async ({ page }) => {
  await page.addInitScript(() => {
    type ViewRecord = { filename: string; definition: unknown }
    const views: ViewRecord[] = [{
      filename: 'Project View.md',
      definition: {
        name: 'Project View', icon: null, color: null, sort: null,
        filters: { all: [{ field: 'type', op: 'equals', value: 'Project' }] },
      },
    }]
    const apply = (handlers: Record<string, ((args?: unknown) => unknown)> | null | undefined) => {
      if (!handlers) return handlers
      handlers.list_views = () => structuredClone(views)
      handlers.save_view_cmd = (args?: unknown) => {
        const next = structuredClone(args as ViewRecord)
        const index = views.findIndex((view) => view.filename === next.filename)
        if (index < 0) views.push(next)
        else views[index] = next
        return null
      }
      return handlers
    }
    let ref = apply((window as Window & { __mockHandlers?: Record<string, ((args?: unknown) => unknown)> }).__mockHandlers) ?? null
    Object.defineProperty(window, '__mockHandlers', {
      configurable: true,
      get: () => apply(ref) ?? ref,
      set: (value) => { ref = apply(value as Record<string, ((args?: unknown) => unknown)> | undefined) ?? null },
    })
  })
  await page.goto('/')
  const sidebar = page.locator('.app__sidebar')

  const view = sidebar.getByText('Project View', { exact: true }).first()
  await expect(view).toBeVisible()
  await view.click({ button: 'right' })
  await page.getByTestId('sidebar-view-context-menu').getByRole('button', { name: 'Pin view' }).click()

  await expect(sidebar.getByTestId('pinned-view-slot')).toContainText('Project View')
  await expect(sidebar.getByText('Project View', { exact: true })).toHaveCount(1)
  await expect(sidebar.getByRole('button', { name: 'Unpin view' })).toBeAttached()

  await sidebar.getByRole('button', { name: 'Unpin view' }).click()
  await expect(sidebar.getByTestId('pinned-view-slot')).toHaveCount(0)
  await expect(sidebar.getByText('Project View', { exact: true })).toBeVisible()
})
