import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Vitest stubs CSS imports, so the sources are read from disk. The paths stay
// literal; the first test fails when a stylesheet is added and not listed here.
const desktopCss: Record<string, string> = {
  '/src/App.css': readFileSync('src/App.css', 'utf8'),
  '/src/components/CalloutBlock.css': readFileSync('src/components/CalloutBlock.css', 'utf8'),
  '/src/components/Editor.css': readFileSync('src/components/Editor.css', 'utf8'),
  '/src/components/EditorTheme.css': readFileSync('src/components/EditorTheme.css', 'utf8'),
  '/src/components/SheetEditor.css': readFileSync('src/components/SheetEditor.css', 'utf8'),
  '/src/components/WikilinkSuggestionMenu.css': readFileSync('src/components/WikilinkSuggestionMenu.css', 'utf8'),
  '/src/components/deleted-notes/DeletedNoteText.css': readFileSync(
    'src/components/deleted-notes/DeletedNoteText.css',
    'utf8',
  ),
  '/src/components/note-list/KanbanLayout.css': readFileSync('src/components/note-list/KanbanLayout.css', 'utf8'),
  '/src/components/note-list/calendar/CalendarLayout.css': readFileSync(
    'src/components/note-list/calendar/CalendarLayout.css',
    'utf8',
  ),
  '/src/components/note-list/graph/GraphLayout.css': readFileSync('src/components/note-list/graph/GraphLayout.css', 'utf8'),
  '/src/fonts.css': readFileSync('src/fonts.css', 'utf8'),
  '/src/index.css': readFileSync('src/index.css', 'utf8'),
  '/src/styles/palette.css': readFileSync('src/styles/palette.css', 'utf8'),
  '/src/styles/syntax-colors.css': readFileSync('src/styles/syntax-colors.css', 'utf8'),
}

const stylesheetPaths = Object.keys(import.meta.glob('/src/**/*.css'))

// On macOS the main window is transparent with a behind-window vibrancy effect.
// WebKit runs scroll-driven animations in WindowServer, which then recomposites
// the whole vibrant window on every frame, even while nothing scrolls. That kept
// the GPU at ~70 % while Tolaria sat idle (pane-scroll-shadow, v2026-11-29).
describe('desktop CSS keeps the compositor idle', () => {
  it('checks every desktop stylesheet', () => {
    expect(Object.keys(desktopCss).sort()).toEqual([...stylesheetPaths].sort())
  })

  it('uses no scroll- or view-driven animation timelines', () => {
    const offenders = Object.entries(desktopCss)
      .filter(([, source]) => /animation-timeline\s*:/.test(source))
      .map(([path]) => path)

    expect(offenders).toEqual([])
  })

  it('keeps the pane scroll shadow static with its cover', () => {
    const indexCss = desktopCss['/src/index.css']

    expect(indexCss.includes('pane-scroll-shadow')).toBe(false)
    expect(indexCss).toMatch(
      /\.app__note-list \[data-virtuoso-scroller\]::after[^{]*\{[^}]*background: var\(--background\);/,
    )
  })
})
