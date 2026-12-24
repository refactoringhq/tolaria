import { useMemo, useRef } from 'react'
import { cn } from '@/lib/utils'
import type { VaultEntry } from '../types'
import { fuzzyMatch } from '../utils/fuzzyMatch'
import { detectIntentionalMouseMovement, type MouseMovementSnapshot } from '../utils/mouseMovement'
import type { NoteReference } from '../utils/ai-context'
import type { CommandAction, CommandGroup } from '../hooks/useCommandRegistry'
import { groupSortKey } from '../hooks/useCommandRegistry'
import { localizeCommandGroup } from '../hooks/commands/localizeCommands'
import { createTranslator, type AppLocale } from '../lib/i18n'
import { formatDroppedPathList } from './inlineWikilinkDropText'
import { CommandPaletteAiMode } from './CommandPaletteAiMode'
import { Input } from './ui/input'
import { useNativePathDrop } from './useNativePathDrop'
import {
  runPaletteCommand,
  submitPaletteAiPrompt,
  usePaletteFocus,
  usePaletteInputState,
  usePaletteKeyboard,
  usePaletteRefs,
  useRootClickClose,
  useSelectedRowScroll,
} from './commandPaletteHooks'

interface CommandPaletteProps {
  open: boolean
  commands: CommandAction[]
  entries?: VaultEntry[]
  claudeCodeReady?: boolean
  aiAgentReady?: boolean
  aiAgentLabel?: string
  aiModeEnabled?: boolean
  aiPromptTargetId?: string
  locale?: AppLocale
  onClose: () => void
}

interface CommandGroupResult {
  group: CommandGroup
  items: CommandAction[]
}

interface ScoredCommand {
  command: CommandAction
  score: number
}

function matchCommand(query: string, command: CommandAction): ScoredCommand | null {
  const labelResult = fuzzyMatch(query, command.label)
  if (labelResult.match) return { command, score: labelResult.score }

  for (const keyword of command.keywords ?? []) {
    const keywordResult = fuzzyMatch(query, keyword)
    if (keywordResult.match) return { command, score: keywordResult.score - 1 }
  }

  const groupResult = fuzzyMatch(query, command.group)
  if (groupResult.match) return { command, score: groupResult.score - 2 }

  return null
}

function groupResults(
  commands: CommandAction[],
  byRelevance: boolean,
): CommandGroupResult[] {
  const groupedCommands = new Map<CommandGroup, CommandAction[]>()

  for (const command of commands) {
    const existing = groupedCommands.get(command.group)
    if (existing) {
      existing.push(command)
      continue
    }
    groupedCommands.set(command.group, [command])
  }

  const entries = Array.from(groupedCommands.entries())
  if (!byRelevance) {
    entries.sort((left, right) => groupSortKey(left[0]) - groupSortKey(right[0]))
  }

  return entries.map(([group, items]) => ({ group, items }))
}

function usePaletteResults(commands: CommandAction[], query: string) {
  const enabledCommands = useMemo(() => commands.filter((command) => command.enabled), [commands])

  const filteredCommands = useMemo(() => {
    if (!query.trim()) return enabledCommands
    return enabledCommands
      .map((command) => matchCommand(query, command))
      .filter((result): result is ScoredCommand => result !== null)
      .sort((left, right) => right.score - left.score)
      .map((result) => result.command)
  }, [enabledCommands, query])

  const hasQuery = query.trim().length > 0
  const groups = useMemo(() => groupResults(filteredCommands, hasQuery), [filteredCommands, hasQuery])

  return {
    groups,
    flatList: groups.flatMap((group) => group.items),
  }
}

function inputSelectionRange(input: HTMLInputElement, fallbackIndex: number) {
  const start = input.selectionStart ?? fallbackIndex
  const end = input.selectionEnd ?? start
  return {
    start: Math.max(0, start),
    end: Math.max(start, end),
  }
}

interface CommandPaletteInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>
  query: string
  onChange: (value: string) => void
  placeholder: string
}

function CommandPaletteInput({
  inputRef,
  query,
  onChange,
  placeholder,
}: CommandPaletteInputProps) {
  const insertNativePathDrop = (paths: string[]) => {
    const droppedPathText = formatDroppedPathList(paths)
    const input = inputRef.current
    if (!droppedPathText || !input) return

    const { start, end } = inputSelectionRange(input, query.length)
    const nextValue = `${query.slice(0, start)}${droppedPathText}${query.slice(end)}`
    const nextCursor = start + droppedPathText.length

    onChange(nextValue)
    window.requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(nextCursor, nextCursor)
    })
  }

  useNativePathDrop({
    targetRef: inputRef,
    onPathDrop: insertNativePathDrop,
  })

  return (
    <Input
      ref={inputRef}
      className="h-auto rounded-none border-x-0 border-t-0 border-b border-border bg-transparent px-4 py-3 text-[15px] text-foreground shadow-none transition-none outline-none placeholder:text-muted-foreground focus-visible:border-border focus-visible:ring-0 md:text-[15px]"
      type="text"
      placeholder={placeholder}
      value={query}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

interface CommandPaletteResultsProps {
  groups: CommandGroupResult[]
  selectedIndex: number
  listRef: React.RefObject<HTMLDivElement | null>
  emptyText: string
  locale: AppLocale
  onHover: (index: number) => void
  onSelect: (command: CommandAction) => void
}

function CommandPaletteResults({
  groups,
  selectedIndex,
  listRef,
  emptyText,
  locale,
  onHover,
  onSelect,
}: CommandPaletteResultsProps) {
  const flatList = groups.flatMap((group) => group.items)
  const lastMouseMoveRef = useRef<MouseMovementSnapshot | null>(null)

  const handleHover = (index: number, event: React.MouseEvent<HTMLButtonElement>) => {
    const decision = detectIntentionalMouseMovement(event.nativeEvent, lastMouseMoveRef.current)
    lastMouseMoveRef.current = decision.snapshot
    if (decision.moved) onHover(index)
  }

  if (flatList.length === 0) {
    return (
      <div className="flex-1 overflow-y-auto py-1" ref={listRef}>
        <div className="px-4 py-6 text-center text-[13px] text-muted-foreground">{emptyText}</div>
      </div>
    )
  }

  const sections = groups.reduce<Array<{ group: CommandGroup; items: CommandAction[]; startIndex: number }>>(
    (acc, group) => {
      const previous = acc.at(-1)
      acc.push({
        ...group,
        startIndex: previous ? previous.startIndex + previous.items.length : 0,
      })
      return acc
    },
    [],
  )

  return (
    <div className="flex-1 overflow-y-auto py-1" ref={listRef}>
      {sections.map(({ group, items, startIndex }) => {
        return (
          <div key={group}>
            <div className="px-4 pb-1 pt-2 text-[11px] font-medium text-muted-foreground">
              {localizeCommandGroup(group, locale)}
            </div>
            {items.map((command, index) => {
              const globalIndex = startIndex + index
              return (
                <CommandRow
                  key={command.id}
                  command={command}
                  selected={globalIndex === selectedIndex}
                  onHover={(event) => handleHover(globalIndex, event)}
                  onSelect={() => onSelect(command)}
                />
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

interface CommandPaletteFooterText {
  aiMode: string
  navigate: string
  select: string
  send: string
  close: string
}

interface CommandPaletteFooterProps {
  aiMode: boolean
  aiAgentLabel?: string
  footerText: CommandPaletteFooterText
}

function CommandPaletteFooter({
  aiMode,
  aiAgentLabel = 'Claude Code',
  footerText,
}: CommandPaletteFooterProps) {
  return (
    <div className="flex items-center gap-4 border-t border-border px-4 py-1.5 text-[11px] text-muted-foreground">
      <span>{aiMode ? footerText.aiMode.replace('{agent}', aiAgentLabel) : footerText.navigate}</span>
      <span>{aiMode ? footerText.send : footerText.select}</span>
      <span>{footerText.close}</span>
    </div>
  )
}

export function CommandPalette({ open, ...props }: CommandPaletteProps) {
  if (!open) return null
  return <OpenCommandPalette {...props} />
}

function commandPaletteFooterText(t: ReturnType<typeof createTranslator>): CommandPaletteFooterText {
  return {
    aiMode: t('command.aiMode', { agent: '{agent}' }),
    navigate: t('command.footerNavigate'),
    select: t('command.footerSelect'),
    send: t('command.footerSend'),
    close: t('command.footerClose'),
  }
}

type OpenCommandPaletteProps = Omit<CommandPaletteProps, 'open'>

function OpenCommandPalette(options: OpenCommandPaletteProps) {
  const {
    commands,
    entries = [],
    claudeCodeReady = true,
    aiAgentReady,
    aiAgentLabel = 'Claude Code',
    aiModeEnabled = true,
    aiPromptTargetId,
    locale = 'en',
    onClose,
  } = options
  const refs = usePaletteRefs()
  const inputState = usePaletteInputState(aiModeEnabled)
  const { aiMode, selectedIndex, setSelectedIndex } = inputState
  const resolvedAiAgentReady = aiAgentReady ?? claudeCodeReady
  const { groups, flatList } = usePaletteResults(commands, inputState.query)
  const t = createTranslator(locale)

  usePaletteFocus(aiMode, refs)
  useSelectedRowScroll(aiMode, selectedIndex, refs.listRef)
  usePaletteKeyboard({ aiMode, flatList, selectedIndex, setSelectedIndex, inputRef: refs.inputRef, onClose })
  useRootClickClose(refs.rootRef, onClose)

  const handleSelectCommand = (command: CommandAction) => runPaletteCommand(command, refs.inputRef.current, onClose)
  const handleSubmitAiPrompt = (text: string, references: NoteReference[]) => submitPaletteAiPrompt(text, references, {
    aiAgentReady: resolvedAiAgentReady,
    aiPromptTargetId,
    onClose,
  })

  return (
    <CommandPaletteShell rootRef={refs.rootRef} aiMode={aiMode} onClose={onClose}>
      {aiMode ? (
        <CommandPaletteAiMode
          entries={entries}
          value={inputState.aiValue}
          claudeCodeReady={claudeCodeReady}
          aiAgentReady={resolvedAiAgentReady}
          aiAgentLabel={aiAgentLabel}
          inputRef={refs.aiInputRef}
          onChange={inputState.handleAiValueChange}
          onSubmit={handleSubmitAiPrompt}
        />
      ) : (
        <>
          <CommandPaletteInput
            inputRef={refs.inputRef}
            query={inputState.query}
            placeholder={t('command.palettePlaceholder')}
            onChange={inputState.handleQueryChange}
          />
          <CommandPaletteResults
            groups={groups}
            selectedIndex={selectedIndex}
            listRef={refs.listRef}
            emptyText={t('command.noMatches')}
            locale={locale}
            onHover={setSelectedIndex}
            onSelect={handleSelectCommand}
          />
          <CommandPaletteFooter aiMode={false} aiAgentLabel={aiAgentLabel} footerText={commandPaletteFooterText(t)} />
        </>
      )}
    </CommandPaletteShell>
  )
}

interface CommandPaletteShellProps {
  rootRef: React.RefObject<HTMLDivElement | null>
  aiMode: boolean
  onClose: () => void
  children: React.ReactNode
}

function CommandPaletteShell({ rootRef, aiMode, onClose, children }: CommandPaletteShellProps) {
  return (
    <div
      ref={rootRef}
      data-command-palette="true"
      className="fixed inset-0 z-[1000] flex justify-center bg-[var(--shadow-dialog)] pt-[15vh]"
    >
      <button
        type="button"
        aria-label="Close command palette"
        className="absolute inset-0 z-0 cursor-default border-0 bg-transparent p-0"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 flex w-[520px] max-h-[440px] max-w-[90vw] flex-col self-start overflow-hidden rounded-xl border border-[var(--border-dialog)] bg-popover shadow-[0_8px_32px_var(--shadow-dialog)]',
          aiMode && 'min-h-[220px]',
        )}
      >
        {children}
      </div>
    </div>
  )
}

interface CommandRowProps {
  command: CommandAction
  selected: boolean
  onHover: (event: React.MouseEvent<HTMLButtonElement>) => void
  onSelect: () => void
}

function CommandRow({ command, selected, onHover, onSelect }: CommandRowProps) {
  return (
    <button
      type="button"
      data-selected={selected}
      className={cn(
        'mx-1 flex w-[calc(100%-0.5rem)] cursor-pointer items-center justify-between rounded-md border-0 bg-transparent px-3 py-1.5 text-left transition-colors',
        selected ? 'bg-accent' : 'hover:bg-secondary',
      )}
      onClick={onSelect}
      onMouseMove={onHover}
    >
      <span className="text-sm text-foreground">{command.label}</span>
      {command.shortcut && <span className="text-[11px] text-muted-foreground">{command.shortcut}</span>}
    </button>
  )
}
