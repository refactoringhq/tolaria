import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'
import type { CommandAction } from '../hooks/useCommandRegistry'
import { rememberFeedbackDialogOpener } from '../lib/feedbackDialogOpener'
import { queueAiPrompt, requestOpenAiChat } from '../utils/aiPromptBridge'
import type { NoteReference } from '../utils/ai-context'

type PaletteFocusTarget = HTMLInputElement | HTMLDivElement | null

export function focusPaletteTarget(target: PaletteFocusTarget) {
  if (!target) return

  target.focus()

  if (!(target instanceof HTMLDivElement)) return

  const selection = window.getSelection()
  if (!selection) return

  const range = document.createRange()
  range.selectNodeContents(target)
  range.collapse(false)
  selection.removeAllRanges()
  selection.addRange(range)
}

export function rememberCommandOpener(command: CommandAction, target: PaletteFocusTarget) {
  if (command.id !== 'open-contribute') return
  rememberFeedbackDialogOpener(target instanceof HTMLElement ? target : null)
}

export function runPaletteCommand(command: CommandAction, opener: PaletteFocusTarget, onClose: () => void) {
  rememberCommandOpener(command, opener)
  onClose()
  command.execute()
}

export interface PaletteRefs {
  inputRef: RefObject<HTMLInputElement | null>
  aiInputRef: RefObject<HTMLDivElement | null>
  listRef: RefObject<HTMLDivElement | null>
  rootRef: RefObject<HTMLDivElement | null>
}

export function usePaletteRefs(): PaletteRefs {
  return {
    inputRef: useRef<HTMLInputElement>(null),
    aiInputRef: useRef<HTMLDivElement>(null),
    listRef: useRef<HTMLDivElement>(null),
    rootRef: useRef<HTMLDivElement>(null),
  }
}

export function usePaletteFocus(aiMode: boolean, refs: PaletteRefs) {
  const { inputRef, aiInputRef } = refs
  useLayoutEffect(() => {
    const target = aiMode ? aiInputRef.current : inputRef.current
    if (!target) return

    focusPaletteTarget(target)
    if (document.activeElement === target) return

    const focusRetry = window.requestAnimationFrame(() => {
      focusPaletteTarget(target)
    })
    return () => window.cancelAnimationFrame(focusRetry)
  }, [aiMode, aiInputRef, inputRef])
}

export function useSelectedRowScroll(aiMode: boolean, selectedIndex: number, listRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    void selectedIndex
    if (aiMode || !listRef.current) return
    const selectedHTMLElement = listRef.current.querySelector('[data-selected="true"]') as HTMLElement | null
    selectedHTMLElement?.scrollIntoView({ block: 'nearest' })
  }, [aiMode, selectedIndex, listRef])
}

interface PaletteKeyboardContext {
  aiMode: boolean
  flatList: CommandAction[]
  selectedIndex: number
  setSelectedIndex: Dispatch<SetStateAction<number>>
  inputRef: RefObject<HTMLInputElement | null>
  onClose: () => void
}

function moveSelection(event: KeyboardEvent, context: PaletteKeyboardContext, delta: number) {
  event.preventDefault()
  const lastIndex = context.flatList.length - 1
  context.setSelectedIndex((current) => (
    delta > 0 ? Math.min(current + delta, lastIndex) : Math.max(current + delta, 0)
  ))
}

function runSelectedCommand(event: KeyboardEvent, context: PaletteKeyboardContext) {
  event.preventDefault()
  const command = context.flatList.at(context.selectedIndex)
  if (!command) return
  runPaletteCommand(command, context.inputRef.current, context.onClose)
}

function handleCommandListKey(event: KeyboardEvent, context: PaletteKeyboardContext) {
  switch (event.key) {
    case 'ArrowDown':
      moveSelection(event, context, 1)
      return
    case 'ArrowUp':
      moveSelection(event, context, -1)
      return
    case 'Enter':
      runSelectedCommand(event, context)
  }
}

function handlePaletteKeyDown(event: KeyboardEvent, context: PaletteKeyboardContext) {
  if (event.key === 'Escape') {
    event.preventDefault()
    context.onClose()
    return
  }

  if (context.aiMode) return
  handleCommandListKey(event, context)
}

export function usePaletteKeyboard(context: PaletteKeyboardContext) {
  const { aiMode, flatList, selectedIndex, setSelectedIndex, inputRef, onClose } = context
  useEffect(() => {
    const keyboardContext = { aiMode, flatList, selectedIndex, setSelectedIndex, inputRef, onClose }
    const handleKeyDown = (event: KeyboardEvent) => handlePaletteKeyDown(event, keyboardContext)

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [aiMode, flatList, onClose, selectedIndex, setSelectedIndex, inputRef])
}

export function useRootClickClose(rootRef: RefObject<HTMLDivElement | null>, onClose: () => void) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const handleRootClick = (event: MouseEvent) => {
      if (event.target === root) onClose()
    }

    root.addEventListener('click', handleRootClick)
    return () => root.removeEventListener('click', handleRootClick)
  }, [onClose, rootRef])
}

export function usePaletteInputState(aiModeEnabled: boolean) {
  const [query, setQuery] = useState('')
  const [aiValue, setAiValue] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  const handleQueryChange = (nextQuery: string) => {
    setSelectedIndex(0)
    if (aiModeEnabled && nextQuery.startsWith(' ')) {
      setAiValue(nextQuery)
      setQuery('')
      return
    }

    setQuery(nextQuery)
  }

  const handleAiValueChange = (nextValue: string) => {
    setSelectedIndex(0)
    if (nextValue.startsWith(' ')) {
      setAiValue(nextValue)
      return
    }

    setAiValue('')
    setQuery(nextValue)
  }

  return {
    query,
    aiValue,
    selectedIndex,
    setSelectedIndex,
    aiMode: aiModeEnabled && aiValue.startsWith(' '),
    handleQueryChange,
    handleAiValueChange,
  }
}

interface AiPromptSubmitContext {
  aiAgentReady: boolean
  aiPromptTargetId?: string
  onClose: () => void
}

export function submitPaletteAiPrompt(text: string, references: NoteReference[], context: AiPromptSubmitContext) {
  if (!text.trim()) {
    context.onClose()
    return
  }

  if (!context.aiAgentReady) return

  if (context.aiPromptTargetId) queueAiPrompt(text, references, context.aiPromptTargetId)
  else queueAiPrompt(text, references)
  requestOpenAiChat()
  context.onClose()
}
