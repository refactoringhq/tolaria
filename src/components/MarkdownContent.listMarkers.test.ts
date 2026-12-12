import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Tailwind's preflight sets `list-style: none` on every list, so the AI chat
// markdown has to restore the markers itself.
function aiMarkdownCss(): string {
  return readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8').replace(/\s+/gu, ' ')
}

describe('AI chat markdown list markers', () => {
  it('shows bullets for unordered lists', () => {
    expect(aiMarkdownCss()).toMatch(/\.ai-markdown ul \{[^}]*list-style-type: disc;/u)
  })

  it('shows numbers for ordered lists', () => {
    expect(aiMarkdownCss()).toMatch(/\.ai-markdown ol \{[^}]*list-style-type: decimal;/u)
  })

  it('uses a distinct bullet for nested unordered lists', () => {
    expect(aiMarkdownCss()).toMatch(/\.ai-markdown li > ul \{[^}]*list-style-type: circle;/u)
  })
})
