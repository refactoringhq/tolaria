import integrityMarkdown from '../test/fixtures/markdown-integrity.md?raw'
import { describe, expect, it } from 'vitest'
import { BlockNoteEditor } from '@blocknote/core'
import { schema } from '../components/editorSchema'
import { syncActiveTabIntoRawBuffer } from '../components/editorRawModeSync'
import { imitateAppleSiliconWebKit } from '../test-utils/appleSiliconWebKit'
import { installRichEditorMarkdownSerializer, serializeRichEditorDocumentToMarkdown } from '../utils/richEditorMarkdown'
import { resolveBlocksForTarget } from './editorBlockResolution'

const source = integrityMarkdown
const path = '/vault/integrity.md'
const longNote = (text: string) => `# Notes\n\n${text}\n\n${'A long note. '.repeat(1_500).trimEnd()}\n`

async function loadedEditor(content = source) {
  const editor = BlockNoteEditor.create({ schema })
  installRichEditorMarkdownSerializer(editor)
  const { blocks } = await resolveBlocksForTarget({ editor, cache: new Map(), content, targetPath: path })
  editor.replaceBlocks(editor.document, blocks)
  return editor
}

describe('real editor Markdown source integrity', () => {
  it('preserves the original source after editing one rich-editor character', async () => {
    const editor = await loadedEditor()
    const first = editor.document[0]
    const content = first.content
    if (!Array.isArray(content)) throw new Error('Expected inline content')
    const edited = content.map(item => item.type === 'text'
      ? { ...item, text: item.text.replace('Inline code:', 'Inline codes:') }
      : item)
    editor.updateBlock(first, { content: edited })
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: source, notePath: path }))
      .toBe(source.replace('Inline code:', 'Inline codes:'))
  })

  it('seeds raw mode from the real source and keeps code spans out of wikilink nodes', async () => {
    const editor = await loadedEditor()
    const rawLatestContentRef = { current: null as string | null }
    expect(syncActiveTabIntoRawBuffer({
      editor,
      activeTabPath: path,
      activeTabContent: source,
      editorContentPath: path,
      rawLatestContentRef,
    })).toBe(source)
    expect(rawLatestContentRef.current).toBe(source)
    expect(editor.document[0].content).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'wikilink' }),
    ]))
  })
  it('preserves source through repeated saves, undo and raw re-entry', async () => {
    const editor = await loadedEditor()
    const first = editor.document[0]
    const content = first.content
    if (!Array.isArray(content)) throw new Error('Expected inline content')
    const edited = content.map(item => item.type === 'text'
      ? { ...item, text: item.text.replace('Inline code:', 'Inline codes:') }
      : item)
    editor.updateBlock(first, { content: edited })
    const saved = serializeRichEditorDocumentToMarkdown({ editor, tabContent: source, notePath: path })
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: saved, notePath: path })).toBe(saved)
    editor.updateBlock(first, { content })
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: saved, notePath: path })).toBe(source)
    expect(syncActiveTabIntoRawBuffer({ editor, activeTabPath: path, activeTabContent: source,
      editorContentPath: path, rawLatestContentRef: { current: null } })).toBe(source)
  })

  it('preserves a raw edit after reparsing into rich mode', async () => {
    const editor = await loadedEditor()
    const rawEdited = source.replace('Entity:', 'Entities:')
    const resolved = await resolveBlocksForTarget({ editor, cache: new Map(), content: rawEdited, targetPath: path })
    editor.replaceBlocks(editor.document, resolved.blocks)
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: rawEdited, notePath: path })).toBe(rawEdited)
  })

  it('keeps original body bytes when frontmatter properties change', async () => {
    const editor = await loadedEditor()
    const withProperties = `---\nstatus: done\n---\n${source}`
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: withProperties, notePath: path }))
      .toBe(withProperties)
  })

  it.each([['italic', '*'], ['strike', '~~']])(
    'keeps the space after %s text outside its markers where WebKit misses what follows an emoji',
    async (style, marker) => {
      const note = '# Tips\n\n🔨 Tip: use it\n'
      imitateAppleSiliconWebKit()
      const editor = await loadedEditor(note)
      editor.updateBlock(editor.document[1], { content: [
        { type: 'text', text: '🔨 Tip: ', styles: { [style]: true } },
        { type: 'text', text: 'use it', styles: {} },
      ] })
      expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: note, notePath: path }))
        .toBe(`# Tips\n\n${marker}🔨 Tip:${marker} use it\n`)
    },
  )

  it('keeps the backslash before a brace where WebKit misses what follows an emoji', async () => {
    imitateAppleSiliconWebKit()
    const editor = await loadedEditor('# Template\n\n🔨 Hello \\{name}\n')
    expect(editor.document[1].content).toMatchObject([{ type: 'text', text: '🔨 Hello \\{name}' }])
  })

  it('formats words at the start of an aligned table and before an escaped brace in a long note', async () => {
    const editor = await loadedEditor(longNote('| _Name_ | Cost |\n| :--- | ---: |\n| Tent | 5 |\n\n_template_\\{name}'))
    const italic = (text: string) => ({ type: 'text', text, styles: { italic: true } })
    expect(editor.document[1].content).toMatchObject({ rows: [{ cells: [{ content: [italic('Name')] }, {}] }, {}] })
    expect(editor.document[2].content).toMatchObject([italic('template'), { text: '\\{name}', styles: {} }])
  })

  it.each([
    'Rename my_long_file_name after 5_000_000 runs',
    'See [[my_long_note_name]] and [[other_long_name|the other]]',
    'Hello \\{first_name} and \\{name}',
  ])('writes "%s" as it was when it is copied in a long note', async (text) => {
    const note = longNote(text)
    const editor = await loadedEditor(note)
    const paragraph = editor.document[1]
    editor.insertBlocks([{ type: 'paragraph', content: paragraph.content }] as never, paragraph, 'after')
    expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: note, notePath: path }))
      .toBe(longNote(`${text}\n\n${text}`))
  })

  it.each(['Price* and **total**', '*all **or** nothing* here'])(
    'changes nothing else when typing after "%s" in a long note',
    async (text) => {
      const note = longNote(text)
      const editor = await loadedEditor(note)
      const paragraph = editor.document[1]
      const typed = { type: 'text', text: ' now', styles: {} }
      editor.updateBlock(paragraph, { content: [...(paragraph.content as never[]), typed] as never })
      expect(serializeRichEditorDocumentToMarkdown({ editor, tabContent: note, notePath: path }))
        .toBe(longNote(`${text} now`))
    },
  )
})
