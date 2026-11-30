import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { DOC_FRONTMATTER_FIELD, DOC_META, DOC_META_MAP } from '../../../packages/protocol/src/index'
import type { RichEditorMarkdownSerializer } from '../../utils/richEditorMarkdown'
import { keepLiveEditOffline } from './liveOfflineEdits'
import { offlineEdit, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

vi.mock('../../utils/richEditorMarkdown', () => ({
  serializeRichEditorDocumentToMarkdown: ({ tabContent }: { tabContent: string }) => `${tabContent}# Live body\n`,
}))

type RemoteWindow = Window & { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

const editor = {} as RichEditorMarkdownSerializer

function liveDoc(): Y.Doc {
  const doc = new Y.Doc()
  doc.getText(DOC_FRONTMATTER_FIELD).insert(0, '---\ntype: Note\n---\n')
  doc.getMap<string>(DOC_META_MAP).set(DOC_META.baseRevision, 'rev-7')
  return doc
}

function setNetwork(online: boolean): void {
  const remote = window as RemoteWindow
  remote.TOLARIA_REMOTE_URL = 'https://server.test'
  remote.TOLARIA_REMOTE_TOKEN = 'token'
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(online)
}

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
  vi.useFakeTimers()
})

afterEach(() => {
  const remote = window as RemoteWindow
  delete remote.TOLARIA_REMOTE_URL
  delete remote.TOLARIA_REMOTE_TOKEN
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('typing into a live document with the network gone (TOL-422)', () => {
  it('keeps its markdown on the device, marked live, on the document\'s base revision', async () => {
    setNetwork(false)
    const doc = liveDoc()
    keepLiveEditOffline({ path: 'a.md', doc, editor })
    keepLiveEditOffline({ path: 'a.md', doc, editor })
    await vi.runAllTimersAsync()
    expect(offlineEdit('a.md')).toEqual({
      path: 'a.md',
      content: '---\ntype: Note\n---\n# Live body\n',
      baseRevision: 'rev-7',
      live: true,
    })
  })

  it('keeps nothing while online: the document sends its edits itself', async () => {
    setNetwork(true)
    keepLiveEditOffline({ path: 'a.md', doc: liveDoc(), editor })
    await vi.runAllTimersAsync()
    expect(offlineEdit('a.md')).toBeUndefined()
  })
})
