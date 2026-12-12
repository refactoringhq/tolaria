import { describe, expect, it } from 'vitest'
import type { VaultEntry } from '../types'
import { extractMarkdownLinkDestinations } from './markdownLinkDestinations'
import { resolveMarkdownLinkTargets } from './markdownNoteLinkTargets'

// Same cases as the Rust save/scan parser (src-tauri/src/vault/parsing/markdown_*_tests.rs),
// so a link shown while typing never disappears after save or rescan.

const ROOT = '/vault'

// Angle-bracketed destinations are built from parts so no literal reads as an HTML tag.
const OPEN_ANGLE = '<'
const angled = (destination: string) => `${OPEN_ANGLE}${destination}>`

function linkTargets(content: string, notes: string[], source = 'a.md'): string[] {
  const entries = [source, ...notes].map((path) => ({ path: `${ROOT}/${path}` }) as VaultEntry)
  const targets = resolveMarkdownLinkTargets(extractMarkdownLinkDestinations(content), `${ROOT}/${source}`, {
    defaultRoot: ROOT,
    entries,
  })
  return [...new Set(targets)].sort()
}

describe('Markdown note link targets', () => {
  it('counts note links and skips images, URLs and code', () => {
    const content = 'See [[b]] and [B](b.md) and [C](sub/c.md#intro). ![image](ignored.png) [site](https://example.com) [mail](mailto:a@example.com) ` [code](ignored.md) `\n```md\n[x](ignored.md)\n```\n    [indented](ignored.md)'
    expect(linkTargets(content, ['b.md', 'sub/c.md', 'ignored.md'])).toEqual(['b', 'sub/c'])
  })

  it('ignores images, including nested image labels', () => {
    expect(linkTargets('![x](b.md) ![alt [nested]](b.md)', ['b.md'])).toEqual([])
  })

  it('ignores unclosed fences and multiline inline code', () => {
    const content = '[real](real.md)\n\n~~~md\n[fake](fake.md)\n~~~\n`code span starts\n[link](inline.md) and ends`'
    expect(linkTargets(content, ['real.md', 'fake.md', 'inline.md'])).toEqual(['real'])
    expect(linkTargets('```\n[x](b.md)', ['b.md'])).toEqual([])
  })

  it('normalizes root-relative, encoded and escaped paths', () => {
    const content = String.raw`[root](/sub/c.md) [space](<../My%20Note.md>) [paren](../sub/part(2).md) [escaped](../sub/escaped\(3\).md) [mixed](../sub/mixed.Md)`
    const notes = ['sub/c.md', 'My Note.md', 'sub/part(2).md', 'sub/escaped(3).md', 'sub/mixed.Md']
    expect(linkTargets(content, notes, 'folder/a.md')).toEqual(['My Note', 'sub/c', 'sub/escaped(3)', 'sub/mixed', 'sub/part(2)'])
  })

  it('keeps backslashes that are not Markdown escapes', () => {
    expect(linkTargets(String.raw`[note](folder\note.md) [end](trail\)`, [String.raw`folder\note.md`])).toEqual([String.raw`folder\note`])
  })

  it('resolves parents and ignores missing, outside and scheme targets', () => {
    const content = '[parent](../parent.md) [colon](../notes/2026:plan.md) [bare colon](2026:plan.md) [named colon](notes:plan.md) [missing](missing.md) [escape](../../outside.md)'
    const notes = ['parent.md', 'sub/2026:plan.md', 'sub/notes:plan.md', 'notes/2026:plan.md']
    expect(linkTargets(content, notes, 'sub/a.md')).toEqual(['notes/2026:plan', 'parent', 'sub/2026:plan'])
  })

  it('ignores every URI scheme and Windows drive path', () => {
    for (const scheme of ['ftp', 'tel', 'data', 'custom+v1']) {
      expect(linkTargets(`[external](${scheme}:target.md)`, [`${scheme}:target.md`])).toEqual([])
    }
    expect(linkTargets('[drive](C:/notes/note.md) [net](//host/b.md)', ['C:/notes/note.md', 'b.md'])).toEqual([])
  })

  it('reads balanced parentheses, nested labels and prose after the link', () => {
    expect(linkTargets('[part](part(2).md)', ['part(2).md'])).toEqual(['part(2)'])
    expect(linkTargets('[outer [text]](c.md)', ['c.md'])).toEqual(['c'])
    expect(linkTargets('[label](note.md "title") prose', ['note.md'])).toEqual(['note'])
  })

  it('does not let a broken link hide a later one', () => {
    expect(linkTargets('[broken](prefix [valid](c.md)', ['c.md'])).toEqual(['c'])
    expect(linkTargets(`[a](${OPEN_ANGLE}unclosed [b](c.md)`, ['c.md'])).toEqual(['c'])
    expect(linkTargets('[a](unclosed', ['c.md'])).toEqual([])
    expect(linkTargets('[empty]() [blank](   )', ['c.md'])).toEqual([])
  })

  it('skips links inside the destination of a link that resolved, like the saved parser', () => {
    expect(linkTargets('[a](b.md "see [x](c.md)")', ['b.md', 'c.md'])).toEqual(['b'])
    expect(linkTargets('[a](b.md [x](c.md))', ['b.md', 'c.md'])).toEqual(['b'])
    expect(linkTargets('[a](missing.md "see [x](c.md)")', ['b.md', 'c.md'])).toEqual(['c'])
    expect(linkTargets('[a](b.md) [x](c.md)', ['b.md', 'c.md'])).toEqual(['b', 'c'])
  })

  it('finds notes added to the vault after an earlier lookup', () => {
    const destinations = extractMarkdownLinkDestinations('[B](b.md) [C](c.md)')
    const first = [{ path: '/vault/a.md' }, { path: '/vault/b.md' }] as VaultEntry[]
    const vault = { defaultRoot: ROOT, entries: first }

    expect(resolveMarkdownLinkTargets(destinations, '/vault/a.md', vault)).toEqual(['b'])
    expect(resolveMarkdownLinkTargets(destinations, '/vault/a.md', { ...vault, entries: [...first] })).toEqual(['b'])
    expect(resolveMarkdownLinkTargets(destinations, '/vault/a.md', {
      ...vault,
      entries: [...first, { path: '/vault/c.md' } as VaultEntry],
    })).toEqual(['b', 'c'])
    expect(resolveMarkdownLinkTargets(destinations, '/vault/a.md', { ...vault, entries: [first[0]] })).toEqual([])
  })

  it('needs a label opened on the same line', () => {
    expect(linkTargets('text](b.md) and [valid](b.md)', ['b.md'])).toEqual(['b'])
    expect(linkTargets('text](b.md)', ['b.md'])).toEqual([])
    expect(linkTargets('[label]\nprose](note.md)', ['note.md'])).toEqual([])
    expect(linkTargets('Unmatched [ prose\nprose](note.md)', ['note.md'])).toEqual([])
    expect(linkTargets('Unmatched [ prose\n[valid](note.md)', ['note.md'])).toEqual(['note'])
    expect(linkTargets(String.raw`\[not a label](note.md)`, ['note.md'])).toEqual([])
  })

  it('keeps delimiters in angle and escaped paths, then falls back to the fragment-free path', () => {
    const content = `[hash](${angled('c#d.md')}) [escaped](a\\?b.md#intro) [heading](${angled('b.md#intro')}) [query](${angled('query.md?view=full')})`
    expect(linkTargets(content, ['a?b.md', 'c#d.md', 'b.md', 'query.md'])).toEqual(['a?b', 'b', 'c#d', 'query'])
  })

  it('decodes percent-encoded bytes and rejects invalid UTF-8', () => {
    const content = '[space](My%20Note.md) [unicode](caf%C3%A9.md) [percent](100%25.md) [plus](plus+sign.md) [hash](hash%23name.md) [bad](bad%FF.md) [raw](50%.md)'
    const notes = ['My Note.md', 'café.md', '100%.md', 'plus+sign.md', 'hash#name.md', '50%.md']
    expect(linkTargets(content, notes)).toEqual(['100%', '50%', 'My Note', 'café', 'hash#name', 'plus+sign'])
  })

  it('resolves inside the source note workspace and ignores non-Markdown files', () => {
    const work = { path: '/work' } as VaultEntry['workspace']
    const entries = [
      { path: '/work/a.md', workspace: work },
      { path: '/work/b.md', workspace: work },
      { path: '/vault/b.md' },
      { path: '/work/c.txt', workspace: work },
    ] as VaultEntry[]
    const destinations = extractMarkdownLinkDestinations('[B](b.md) [root](/b.md) [C](c.txt) [up](../vault/b.md)')

    expect(resolveMarkdownLinkTargets(destinations, '/work/a.md', { defaultRoot: '/vault', entries })).toEqual(['b', 'b'])
    expect(resolveMarkdownLinkTargets(destinations, String.raw`C:\vault\x.md`, { defaultRoot: String.raw`C:\vault`, entries: [{ path: String.raw`C:\vault\b.md` } as VaultEntry] })).toEqual(['b', 'b', 'b'])
  })
})
