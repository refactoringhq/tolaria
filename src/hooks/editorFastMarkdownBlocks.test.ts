import { afterEach, describe, expect, it, vi } from 'vitest'
import { imitateAppleSiliconWebKit } from '../test-utils/appleSiliconWebKit'
import {
  tryParseFastMarkdownBlocks,
  tryParseFastMarkdownBlocksOffThread,
} from './editorFastMarkdownBlocks'

function commonLongNoteMarkdown(): string {
  return [
    '# Project Alpha',
    '',
    'A paragraph with **bold**, *italic*, ~~strike~~, `code`, and [docs](https://example.com).',
    '',
    '- Parent',
    '  - Child',
    '- [x] Done',
    '1. First',
    '2. Second',
    '',
    '> Quote',
    '',
    '```ts',
    'const answer = 42',
    '```',
    '',
    '| Name | Status |',
    '| --- | --- |',
    '| Alpha | Ready |',
    '',
    '---',
  ].join('\n')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('tryParseFastMarkdownBlocks', () => {
  it('parses common long-note Markdown blocks directly', () => {
    const result = tryParseFastMarkdownBlocks(commonLongNoteMarkdown())

    expect(result.supported).toBe(true)
    expect(result.blocks).toEqual([
      expect.objectContaining({ type: 'heading', props: expect.objectContaining({ level: 1 }) }),
      expect.objectContaining({
        type: 'paragraph',
        content: expect.arrayContaining([
          expect.objectContaining({ styles: expect.objectContaining({ bold: true }), text: 'bold' }),
          expect.objectContaining({ styles: expect.objectContaining({ italic: true }), text: 'italic' }),
          expect.objectContaining({ styles: expect.objectContaining({ strike: true }), text: 'strike' }),
          expect.objectContaining({ styles: expect.objectContaining({ code: true }), text: 'code' }),
          expect.objectContaining({ type: 'link', href: 'https://example.com' }),
        ]),
      }),
      expect.objectContaining({
        type: 'bulletListItem',
        children: [expect.objectContaining({ type: 'bulletListItem' })],
      }),
      expect.objectContaining({ type: 'checkListItem', props: expect.objectContaining({ checked: true }) }),
      expect.objectContaining({ type: 'numberedListItem' }),
      expect.objectContaining({ type: 'numberedListItem', props: expect.objectContaining({ start: 2 }) }),
      expect.objectContaining({ type: 'quote' }),
      expect.objectContaining({ type: 'codeBlock', props: expect.objectContaining({ language: 'ts' }) }),
      expect.objectContaining({ type: 'table' }),
      expect.objectContaining({ type: 'divider' }),
    ])
  })

  it('keeps large number-led, formatted paragraphs as paragraphs with bounded parse time', () => {
    const markdown = Array.from({ length: 211 }, (_, index) => {
      const body = Array.from({ length: 20 }, (_, part) =>
        `*Recognition* is a long formatted paragraph with **bold text**, _italic text_, and plain explanatory words ${index}-${part}.`,
      ).join(' ')
      return `${index + 1} ${body}`
    }).join('\n\n')

    const result = tryParseFastMarkdownBlocks(markdown)

    expect(result.supported).toBe(true)
    expect(result.blocks).toHaveLength(211)
    expect(result.blocks.every(block => block.type === 'paragraph')).toBe(true)
    expect(result.metrics.sourceBytes).toBeGreaterThan(450_000)
    expect(result.metrics.durationMs).toBeLessThan(1_000)
  })

  it('reads a huge paragraph full of unclosed markers in bounded time', () => {
    const result = tryParseFastMarkdownBlocks('_open '.repeat(40_000) + 'close* '.repeat(40_000))

    expect(result.blocks).toHaveLength(1)
    // It takes about 0.1 s, or half a minute when each marker looks back over all the others.
    expect(result.metrics.durationMs).toBeLessThan(5_000)
  })

  it('parses standalone Markdown images into BlockNote-compatible blocks', () => {
    const result = tryParseFastMarkdownBlocks([
      '![diagram](attachments/diagram.png)',
      '',
      '![](attachments/empty-alt.png)',
    ].join('\n'))

    expect(result.supported).toBe(true)
    expect(result.blocks).toEqual([
      { type: 'image', props: { name: 'diagram', url: 'attachments/diagram.png' }, children: [] },
      { type: 'image', props: { name: '', url: 'attachments/empty-alt.png' }, children: [] },
    ])
  })

  it('reads the name of an image where WebKit misses what follows an emoji', () => {
    imitateAppleSiliconWebKit()

    const { blocks } = tryParseFastMarkdownBlocks('![🔨 [draft\\]](attachments/plan.png)')

    expect(blocks).toMatchObject([{ type: 'image', props: { name: '🔨 [draft]' } }])
  })

  it('rejects ambiguous Markdown constructs that need BlockNote parsing to preserve semantics', () => {
    const html = tryParseFastMarkdownBlocks('<aside>custom html</aside>')
    const referenceLink = tryParseFastMarkdownBlocks('[docs]: https://example.com')
    const inlineImage = tryParseFastMarkdownBlocks('Before ![diagram](attachments/diagram.png) after')

    expect(html.supported).toBe(false)
    expect(html.metrics.fallbackReason).toBe('html-block')
    expect(referenceLink.supported).toBe(false)
    expect(referenceLink.metrics.fallbackReason).toBe('reference-link')
    expect(inlineImage.supported).toBe(false)
    expect(inlineImage.metrics.fallbackReason).toBe('markdown-image')
  })

  it('emits BlockNote-compatible hrefs for external links in large-note blocks', () => {
    const result = tryParseFastMarkdownBlocks(
      '[Obsidian](https://obsidian.md/) and [Tolaria](https://tolaria.md/)',
    )
    const paragraph = result.blocks.at(0)

    expect(result.supported).toBe(true)
    expect(paragraph).toMatchObject({
      type: 'paragraph',
      content: [
        {
          type: 'link',
          href: 'https://obsidian.md/',
          content: [{ type: 'text', text: 'Obsidian', styles: {} }],
        },
        { type: 'text', text: ' and ', styles: {} },
        {
          type: 'link',
          href: 'https://tolaria.md/',
          content: [{ type: 'text', text: 'Tolaria', styles: {} }],
        },
      ],
    })
  })

  it('parses bare task-list markers as empty checklist blocks', () => {
    const markdown = [
      '> 工作项',
      '',
      '- [ ]',
      '',
      '> 非工作项',
      '',
      '- [x]',
    ].join('\n')

    const result = tryParseFastMarkdownBlocks(markdown)
    const checklistBlocks = result.blocks.filter(block => block.type === 'checkListItem')

    expect(result.supported).toBe(true)
    expect(checklistBlocks).toEqual([
      expect.objectContaining({ content: [], props: expect.objectContaining({ checked: false }) }),
      expect.objectContaining({ content: [], props: expect.objectContaining({ checked: true }) }),
    ])
  })

  it('parses bare list markers as empty list items', () => {
    const result = tryParseFastMarkdownBlocks('- tea\n-\n- \n  *\n\n2.\n3. \n\n## Tasks\n+')
    const items = (blocks: typeof result.blocks): unknown[] => blocks.map(block => (
      [block.type, block.content, ...items(block.children)]
    ))

    expect(items(result.blocks)).toEqual([
      ['bulletListItem', [expect.objectContaining({ text: 'tea' })]],
      ['bulletListItem', []],
      ['bulletListItem', [], ['bulletListItem', []]],
      ['numberedListItem', []],
      ['numberedListItem', []],
      ['heading', [expect.objectContaining({ text: 'Tasks' })]],
      ['bulletListItem', []],
    ])
  })

  it.each(['-', '- ', '*', '2026.'])('keeps "%s" right below text as part of that text', (marker) => {
    const { blocks } = tryParseFastMarkdownBlocks(`One\n${marker}\ntwo`)

    expect(blocks).toMatchObject([{ type: 'paragraph', content: [{ text: `One\n${marker.trim()}\ntwo` }] }])
  })

  it.each([
    ['## Learning C#', 'Learning C#'],
    ['## Tea #1', 'Tea #1'],
    ['## Tea ##  ', 'Tea'],
    ['## ##', ''],
    ['##', ''],
  ])('reads the text of the heading "%s"', (line, text) => {
    const { blocks } = tryParseFastMarkdownBlocks(line)

    expect(blocks).toMatchObject([{ type: 'heading', props: { level: 2 }, content: text ? [{ text }] : [] }])
  })

  it('keeps emoji-led list items apart where WebKit misses line breaks after an emoji', () => {
    imitateAppleSiliconWebKit()

    const { blocks } = tryParseFastMarkdownBlocks([
      '- 📱 Product',
      '- 🔨 Tech',
      '- 🚚 Process',
      '- 🪴 Team',
      '',
      'The same four.',
    ].join('\n'))

    expect(blocks).toMatchObject([
      { type: 'bulletListItem', content: [{ text: '📱 Product' }] },
      { type: 'bulletListItem', content: [{ text: '🔨 Tech' }] },
      { type: 'bulletListItem', content: [{ text: '🚚 Process' }] },
      { type: 'bulletListItem', content: [{ text: '🪴 Team' }] },
      { type: 'paragraph', content: [{ text: 'The same four.' }] },
    ])
  })

  it('uses the same parser result through the off-thread wrapper fallback in tests', async () => {
    const result = await tryParseFastMarkdownBlocksOffThread('# Title\n\nBody')

    expect(result.supported).toBe(true)
    expect(result.blocks).toEqual([
      expect.objectContaining({ type: 'heading' }),
      expect.objectContaining({ type: 'paragraph' }),
    ])
  })
})
