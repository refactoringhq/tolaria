import { afterEach, describe, expect, it, vi } from 'vitest'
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

/**
 * Stands in for WebKit on Apple Silicon (macOS 15.6 and 26.0), because our tests run on x86. When it
 * splits by a regex with the `u` flag, it moves two characters at a time once it has passed an emoji, so
 * it misses the line breaks at an odd distance.
 */
function splitLinesLikeAppleSiliconWebKit(): void {
  const split = RegExp.prototype[Symbol.split]
  vi.spyOn(RegExp.prototype, Symbol.split).mockImplementation(function (this: RegExp, text: string, limit?: number) {
    if (!this.unicode || this.source !== '\\r?\\n') return split.call(this, text, limit)
    const lines: string[] = []
    let start = 0
    let step = 1
    for (let at = 0; at < text.length; at += step) {
      if (text.charAt(at) === '\n') {
        lines.push(text.slice(start, at))
        start = at + 1
        step = 1
      } else if ((text.codePointAt(at) ?? 0) > 0xffff) {
        step = 2
      }
    }
    return [...lines, text.slice(start)]
  })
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

  it.each([
    ['```', ''],
    ['```text', 'text'],
  ])('tells an unlabeled fence from an explicit plain text one: %s', (fence, language) => {
    const result = tryParseFastMarkdownBlocks([fence, 'Pick a type.', '```'].join('\n'))

    expect(result.blocks?.[0]).toMatchObject({ type: 'codeBlock', props: { language } })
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

  it('keeps emoji-led list items apart where WebKit misses line breaks after an emoji', () => {
    splitLinesLikeAppleSiliconWebKit()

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
