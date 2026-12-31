import { useMemo } from 'react'
import { mayRunCommand } from '../lib/sharing/changingCommands'
import { isCommandFor } from '../lib/sharing/sharedNotesCommands'
import { changeRights } from '../lib/sharing/vaultAccess'
import { localizeCommandActions } from './commands/localizeCommands'
import type { CommandAction } from './commands/types'
import type { CommandRegistryConfig } from './commandRegistryConfig'
import {
  useActiveCommandEntry,
  useAiCommandGroup,
  useFilterCommandGroup,
  useGitCommandGroup,
  useNavigationCommandGroup,
  useNoteCommandGroup,
  useSettingsCommandGroup,
  useTypeCommandGroup,
  useViewCommandGroup,
} from './useCommandRegistryGroups'
import { useSharedNotesReader } from './useSharedNotesView'
import { useVaultAccess } from './useVaultAccess'

// Re-export types and helpers for backward compatibility
export type { CommandAction, CommandGroup } from './commands/types'
export { groupSortKey } from './commands/types'
export { pluralizeType, buildTypeCommands } from './commands/typeCommands'
export { extractVaultTypes } from '../utils/vaultTypes'
export { buildViewCommands } from './commands/viewCommands'

export function useCommandRegistry(config: CommandRegistryConfig): CommandAction[] {
  const reader = useSharedNotesReader()
  const access = useVaultAccess()
  const activeEntry = useActiveCommandEntry(config)
  const navigationCommands = useNavigationCommandGroup(config)
  const noteCommands = useNoteCommandGroup(config, activeEntry)
  const gitCommands = useGitCommandGroup(config)
  const viewCommands = useViewCommandGroup(config)
  const settingsCommands = useSettingsCommandGroup(config)
  const aiCommands = useAiCommandGroup(config)
  const typeCommands = useTypeCommandGroup(config)
  const filterCommands = useFilterCommandGroup(config)
  const commands = useMemo(() => [
    ...navigationCommands,
    ...noteCommands,
    ...gitCommands,
    ...viewCommands,
    ...settingsCommands,
    ...aiCommands,
    ...typeCommands,
    ...filterCommands,
  ], [
    navigationCommands, noteCommands, gitCommands, viewCommands,
    settingsCommands, aiCommands, typeCommands, filterCommands,
  ])

  return useMemo(() => {
    const rights = changeRights(access, config.activeTabPath)
    const available = commands.filter(({ id }) => isCommandFor(reader, id) && mayRunCommand(rights, id))
    return localizeCommandActions(available, config.locale)
  }, [access, commands, config.activeTabPath, config.locale, reader])
}
