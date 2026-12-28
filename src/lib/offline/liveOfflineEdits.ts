import type * as Y from 'yjs'
import { DOC_FRONTMATTER_FIELD, DOC_META, DOC_META_MAP } from '../../../packages/protocol/src/index'
import { type RichEditorMarkdownSerializer, serializeRichEditorDocumentToMarkdown } from '../../utils/richEditorMarkdown'
import { isWaitingForConnection, liveNotePath } from '../liveNoteDocuments'
import { keepOfflineEdit } from './offlineEdits'
import { isWebOffline } from './offlineMode'

/**
 * A note whose live document was open when the connection went keeps its document editable: the
 * provider sends the edits itself once it reconnects. A reload or another note would drop that
 * document, so its markdown is also kept in the offline outbox, marked live (TOL-422), however
 * the connection was lost: the network, the server, or the end of the session (TOL-639).
 */

export interface LiveOfflineEditSource {
  path: string
  doc: Y.Doc
  editor: RichEditorMarkdownSerializer
}

const KEEP_DELAY_MS = 300
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function liveMarkdown({ path, doc, editor }: LiveOfflineEditSource): string {
  const frontmatter = doc.getText(DOC_FRONTMATTER_FIELD).toString()
  return serializeRichEditorDocumentToMarkdown({ editor, notePath: path, tabContent: frontmatter })
}

function keepNow(source: LiveOfflineEditSource): Promise<void> {
  const baseRevision = source.doc.getMap<string>(DOC_META_MAP).get(DOC_META.baseRevision) ?? null
  const path = liveNotePath(source.doc) ?? source.path
  return keepOfflineEdit({ path, content: liveMarkdown(source), baseRevision, live: true })
}

/** Called on every change of a bound editor; while nothing typed is sent, the latest markdown is kept shortly after. */
export function keepLiveEditOffline(source: LiveOfflineEditSource): void {
  if (!isWebOffline() && !isWaitingForConnection(source.doc)) return
  clearTimeout(timers.get(source.path))
  timers.set(
    source.path,
    setTimeout(() => {
      timers.delete(source.path)
      keepNow(source).catch((error: unknown) => {
        console.warn('[offline] A live edit could not be kept offline:', error)
      })
    }, KEEP_DELAY_MS),
  )
}
