import { useEffect, useState, type ComponentType } from 'react'
import type { EditorProps } from './Editor'
import { EditorStartupFallback } from './EditorStartupFallback'
import { markStartupPhase } from '../lib/startupPerformance'
import { waitForEditorTurn } from './editorLoadTurn'
import { PhoneNoteBackBar } from './phone/PhoneNoteBackBar'
import { SharedNoteGone } from './shared-notes/SharedNoteGone'
import { useSharedNotesReader } from '../hooks/useSharedNotesView'

let editorModulePromise: Promise<{ Editor: ComponentType<EditorProps> }> | null = null

function loadEditorModule(): Promise<{ Editor: ComponentType<EditorProps> }> {
  editorModulePromise ??= (() => {
    markStartupPhase('editor_module_requested')
    return import('./Editor').then((module) => {
      markStartupPhase('editor_module_loaded')
      return module
    })
  })()
  return editorModulePromise
}

function LoadedEditor(props: EditorProps & { Editor: ComponentType<EditorProps> }) {
  const { Editor, ...editorProps } = props
  useEffect(() => { markStartupPhase('editor_committed') }, [])
  return <Editor {...editorProps} />
}

/** The editor, or its place until it is loaded. A shared note that is gone says so (TOL-637). */
function EditorSurface({ Editor, ...props }: EditorProps & { Editor: ComponentType<EditorProps> | null }) {
  const reader = useSharedNotesReader()
  const nothingOpen = !props.isVaultLoading && props.activeTabPath === null
  if (reader && nothingOpen) return <SharedNoteGone reader={reader} locale={props.locale ?? 'en'} />
  return Editor ? <LoadedEditor Editor={Editor} {...props} /> : <EditorStartupFallback {...props} />
}

function commitLoadedEditor(
  lifecycle: AbortController,
  setEditor: (value: ComponentType<EditorProps>) => void,
  Editor: ComponentType<EditorProps>,
): void {
  if (!lifecycle.signal.aborted) setEditor(Editor)
}

export function LazyEditor(props: EditorProps) {
  const [Editor, setEditor] = useState<ComponentType<EditorProps> | null>(null)

  useEffect(() => {
    const lifecycle = new AbortController()
    void (async () => {
      if (!props.activeTabPath) await waitForEditorTurn()
      if (lifecycle.signal.aborted) return
      const module = await loadEditorModule()
      commitLoadedEditor(lifecycle, (Editor) => { setEditor(() => Editor) }, module.Editor)
    })()
    return () => { lifecycle.abort() }
  }, [props.activeTabPath])

  return (
    <>
      <PhoneNoteBackBar notePath={props.activeTabPath} locale={props.locale ?? 'en'} />
      <EditorSurface Editor={Editor} {...props} />
    </>
  )
}
