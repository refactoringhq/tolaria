import { useMemo } from 'react'
import { AiWorkspaceWindowApp } from './components/AiWorkspaceWindowApp'
import { MainApp } from './components/main-app/MainApp'
import { getNoteWindowParams, isAiWorkspaceWindow, isNoteWindow } from './utils/windowMode'
import './App.css'

// Type declarations for mock content storage and test overrides
declare global {
  interface Window {
    __mockContent?: Record<string, string>
    __mockHandlers?: Record<string, (args?: unknown) => unknown>
  }
}

function App() {
  const noteWindowParams = useMemo(() => isNoteWindow() ? getNoteWindowParams() : null, [])
  const aiWorkspaceWindow = useMemo(() => isAiWorkspaceWindow(), [])

  if (aiWorkspaceWindow) return <AiWorkspaceWindowApp />

  return <MainApp noteWindowParams={noteWindowParams} />
}

export default App
