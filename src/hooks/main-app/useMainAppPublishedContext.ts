import { useShownDeletedNote } from '../../lib/deletedNotes/deletedNotesStore'
import { inboxCountForScope, noteListEntriesForScope } from '../../utils/pinnedViewScope'
import { useAiWorkspacePublishedContext } from '../useAiWorkspacePublishedContext'
import { useAppCommands } from '../useAppCommands'
import { mainAppCommandOptions } from './mainAppCommandOptions'
import type { MainAppEditorState } from './useMainAppEditorState'

export type MainAppContext = ReturnType<typeof useMainAppPublishedContext>

export function useMainAppPublishedContext(ctx: MainAppEditorState) {
  const { pinnedSavedView, effectiveSelection, visibleEntries, inboxPeriod } = ctx
  const commands = useAppCommands(mainAppCommandOptions(ctx, useShownDeletedNote() !== null))
  const {
    inboxCount,
    noteList: aiNoteList,
    noteListFilter: aiNoteListFilter,
  } = useAiWorkspacePublishedContext({
    activeTab: ctx.activeTab,
    allNotesFileVisibility: ctx.allNotesFileVisibility,
    context: ctx.aiWorkspaceWindowContext,
    effectiveSelection,
    entries: visibleEntries,
    inboxPeriod,
    tabs: ctx.notes.tabs,
    views: ctx.vault.views,
  })
  const sidebarInboxCount = inboxCountForScope(
    inboxCount,
    pinnedSavedView.scopedEntries,
    inboxPeriod,
    pinnedSavedView.isPinned,
  )
  const noteListEntries = noteListEntriesForScope(
    effectiveSelection,
    visibleEntries,
    pinnedSavedView.scopedEntries,
    pinnedSavedView.isPinned,
  )
  return { ...ctx, commands, aiNoteList, aiNoteListFilter, sidebarInboxCount, noteListEntries }
}
