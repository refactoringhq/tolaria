import { useEffect } from 'react'
import type { useCreateBlockNote } from '@blocknote/react'
import { shouldStripAutoLinkedLocalFileMark } from '../utils/editorLinkAutolink'

const FILENAME_AUTOLINK_GUARD_META = 'tolaria-filename-autolink-guard'

type TiptapLinkMark = {
  attrs?: {
    href?: string
  }
  type: unknown
}

type TiptapTextNode = {
  isText?: boolean
  marks?: TiptapLinkMark[]
  nodeSize: number
  text?: string | null
}

type BlockNoteEditor = ReturnType<typeof useCreateBlockNote>
type TiptapEditor = BlockNoteEditor['_tiptapEditor']
type GuardTransaction = { docChanged?: boolean; getMeta: (key: string) => unknown }
type LinkRange = { from: number; to: number }

function hasTextContent(node: TiptapTextNode) {
  return Boolean(node.isText && node.text && node.marks?.length)
}

function linkMarkHref(mark: TiptapLinkMark, linkMarkType: unknown): string | null {
  const href = mark.type === linkMarkType ? mark.attrs?.href : undefined
  return typeof href === 'string' ? href : null
}

function isAccidentalFilenameLinkMark(
  mark: TiptapLinkMark,
  linkMarkType: unknown,
  text: string,
) {
  const href = linkMarkHref(mark, linkMarkType)
  return href !== null && shouldStripAutoLinkedLocalFileMark({
    href: { raw: href },
    text: { raw: text },
  })
}

function hasEditorEventApi(tiptap: TiptapEditor | undefined) {
  return Boolean(tiptap && typeof tiptap.on === 'function' && typeof tiptap.off === 'function')
}

function nodeHasAccidentalFilenameLink(node: TiptapTextNode, linkMarkType: unknown) {
  const text = node.text ?? ''
  const marks = node.marks ?? []
  return hasTextContent(node) && marks.some((mark) => isAccidentalFilenameLinkMark(mark, linkMarkType, text))
}

function collectAccidentalFilenameLinkRanges(editor: BlockNoteEditor) {
  const linkMarkType = editor._tiptapEditor?.schema?.marks?.link
  if (!linkMarkType) {
    return []
  }

  const ranges: LinkRange[] = []
  editor._tiptapEditor.state.doc.descendants((node: TiptapTextNode, pos: number) => {
    if (nodeHasAccidentalFilenameLink(node, linkMarkType)) {
      ranges.push({ from: pos, to: pos + node.nodeSize })
    }
  })

  return ranges
}

function shouldSkipGuardRun(applyingGuard: boolean, transaction: GuardTransaction) {
  return (
    applyingGuard
    || !transaction.docChanged
    || transaction.getMeta(FILENAME_AUTOLINK_GUARD_META)
  )
}

function removeLinkRanges(editor: BlockNoteEditor, ranges: LinkRange[]) {
  const tr = editor._tiptapEditor.state.tr
  for (const range of ranges) {
    tr.removeMark(range.from, range.to, editor._tiptapEditor.schema.marks.link)
  }

  return tr
}

function buildGuardTransaction(editor: BlockNoteEditor) {
  const ranges = collectAccidentalFilenameLinkRanges(editor)
  if (ranges.length === 0) {
    return null
  }

  const tr = removeLinkRanges(editor, ranges)
  return tr.docChanged ? tr : null
}

function createFilenameAutolinkGuard(editor: BlockNoteEditor, tiptap: TiptapEditor) {
  let applyingGuard = false

  return ({ transaction }: { transaction: GuardTransaction }) => {
    if (shouldSkipGuardRun(applyingGuard, transaction)) {
      return
    }

    const tr = buildGuardTransaction(editor)
    if (!tr) {
      return
    }

    tr.setMeta(FILENAME_AUTOLINK_GUARD_META, true)
    tr.setMeta('addToHistory', false)
    applyingGuard = true
    tiptap.view.dispatch(tr)
    applyingGuard = false
  }
}

export function useFilenameAutolinkGuard(editor: BlockNoteEditor) {
  useEffect(() => {
    const tiptap = editor._tiptapEditor
    if (!hasEditorEventApi(tiptap)) {
      return
    }

    const stripAccidentalFilenameAutolinks = createFilenameAutolinkGuard(editor, tiptap)
    tiptap.on('update', stripAccidentalFilenameAutolinks)

    return () => {
      tiptap.off('update', stripAccidentalFilenameAutolinks)
    }
  }, [editor])
}
