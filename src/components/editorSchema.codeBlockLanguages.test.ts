import { BlockNoteEditor } from '@blocknote/core'
import { describe, expect, it } from 'vitest'
import { blocksToMarkdownDirect } from '../utils/blockNoteDirectMarkdown'
import { inferCodeBlockLanguages } from '../utils/codeBlockLanguage'
import { schema } from './editorSchema'

describe('editor schema code block languages', () => {
  it.each([
    ['sql', 'sql'],
    ['powershell', 'powershell'],
    ['ps1', 'powershell'],
    ['vbscript', 'vbscript'],
    ['vb', 'vbscript'],
    ['php', 'php'],
  ])('imports %s fences as %s code blocks and exports the canonical fence', async (fence, language) => {
    const editor = BlockNoteEditor.create({ schema })
    const blocks = await editor.tryParseMarkdownToBlocks([
      `\`\`\`${fence}`,
      'example',
      '```',
    ].join('\n'))
    const repairedBlocks = inferCodeBlockLanguages(blocks) as typeof blocks

    expect(repairedBlocks[0]).toMatchObject({
      type: 'codeBlock',
      props: { language },
    })
    expect(editor.blocksToMarkdownLossy(repairedBlocks)).toContain(`\`\`\`${language}`)
  })

  it.each([
    ['explicit plain text', '```text\nChoose the type of note.\n```', '```text\nChoose the type of note.\n```'],
    ['unlabeled prose', '```\nJust a sentence.\n```', '```\nJust a sentence.\n```'],
    ['unlabeled code', '```\nconst total: number = 1\n```', '```typescript\nconst total: number = 1\n```'],
  ])('reopens and saves %s without losing the language choice', async (_name, source, saved) => {
    const editor = BlockNoteEditor.create({ schema })
    const blocks = inferCodeBlockLanguages(await editor.tryParseMarkdownToBlocks(source))

    expect(blocksToMarkdownDirect(blocks).markdown).toBe(saved)
  })
})
