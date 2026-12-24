import type { ModifiedFile } from '../types'
import { trackEvent } from '../lib/telemetry'
import { generateAutomaticCommitMessage } from '../utils/automaticCommitMessage'
import { trackCommitMessageGenerated } from '../lib/productAnalytics'
import { generateCommitMessageDraft } from '../utils/commitMessageDraft'
import type {
  AutomaticCheckpointCommand,
  AutomaticCheckpointContext,
  AutomaticCheckpointRunConfig,
  CommitFlowConfig,
  ExecutedCheckpoint,
  FinalizeCheckpointArgs,
  RepositoryCheckpointResult,
  Translator,
} from './useCommitFlowTypes'
import {
  checkpointToastMessage,
  commitModeFromRemoteStatus,
  executeCommitAction,
  formatAutoGitFailureToast,
  isPushRejected,
  loadFileDiff,
  nothingToCommitToast,
  pushCommittedChanges,
  shouldRetryPush,
} from './useCommitFlowGit'

export function createAutomaticCheckpointCommand({
  remoteStatus,
  vaultPath,
  message,
}: AutomaticCheckpointContext & {
  message: string
}): AutomaticCheckpointCommand | null {
  if (message.length > 0) {
    return { action: 'commit', remoteStatus, vaultPath, message }
  }

  if (shouldRetryPush(remoteStatus)) {
    return { action: 'push_only', remoteStatus, vaultPath }
  }

  return null
}

export async function executeAutomaticCheckpoint(command: AutomaticCheckpointCommand): Promise<ExecutedCheckpoint> {
  if (command.action === 'push_only') {
    return {
      action: 'push_only',
      result: await pushCommittedChanges({ vaultPath: command.vaultPath }),
    }
  }

  const result = await executeCommitAction({
    vaultPath: command.vaultPath,
    message: command.message ?? '',
    commitMode: commitModeFromRemoteStatus(command.remoteStatus),
  })
  trackEvent('commit_made')
  return { action: 'commit', result }
}

export function uniqueVaultPaths(paths: string[]): string[] {
  const seen = new Set<string>()
  return paths.filter((path) => {
    const trimmed = path.trim()
    if (!trimmed || seen.has(trimmed)) return false
    seen.add(trimmed)
    return true
  })
}

export function checkpointVaultPaths({
  automaticVaultPaths,
  vaultPath,
}: Pick<CommitFlowConfig, 'automaticVaultPaths' | 'vaultPath'>): string[] {
  const configuredPaths = automaticVaultPaths && automaticVaultPaths.length > 0 ? automaticVaultPaths : [vaultPath]
  const paths = uniqueVaultPaths(configuredPaths)
  return paths.length > 0 ? paths : [vaultPath]
}

export function checkpointLoadOptions(config: Pick<CommitFlowConfig, 'autoGitAiCommitMessagesEnabled'>) {
  return config.autoGitAiCommitMessagesEnabled === true ? { includeStats: true } : undefined
}

export function loadCheckpointModifiedFiles(
  vaultPath: string,
  config: Pick<CommitFlowConfig, 'autoGitAiCommitMessagesEnabled' | 'loadModifiedFilesForVaultPath'>,
) {
  const options = checkpointLoadOptions(config)
  return options
    ? config.loadModifiedFilesForVaultPath(vaultPath, options)
    : config.loadModifiedFilesForVaultPath(vaultPath)
}

export async function automaticCheckpointMessage(
  files: ModifiedFile[],
  vaultPath: string,
  config: Pick<
    CommitFlowConfig,
    'aiFeaturesEnabled' | 'autoGitAiCommitMessagesEnabled' | 'commitMessageTarget' | 'commitMessageTargetReady'
  >,
) {
  if (config.autoGitAiCommitMessagesEnabled !== true) {
    return {
      aiAttempted: false,
      fileCount: files.length,
      message: generateAutomaticCommitMessage(files),
      source: 'fallback' as const,
    }
  }

  const result = await generateCommitMessageDraft({
    aiFeaturesEnabled: config.aiFeaturesEnabled,
    files,
    loadFileDiff: (file) => loadFileDiff({ path: file.path, vaultPath: file.vaultPath ?? vaultPath }),
    target: config.commitMessageTarget,
    targetReady: config.commitMessageTargetReady,
  })
  if (result.message) trackCommitMessageGenerated({ ...result, surface: 'autogit' })
  return result
}

export async function checkpointRepository(
  vaultPath: string,
  config: Pick<
    CommitFlowConfig,
    | 'aiFeaturesEnabled'
    | 'autoGitAiCommitMessagesEnabled'
    | 'commitMessageTarget'
    | 'commitMessageTargetReady'
    | 'loadModifiedFilesForVaultPath'
    | 'resolveRemoteStatusForVaultPath'
  >,
): Promise<RepositoryCheckpointResult> {
  const remoteStatus = await config.resolveRemoteStatusForVaultPath(vaultPath)
  const modifiedFiles = await loadCheckpointModifiedFiles(vaultPath, config)
  const draft = await automaticCheckpointMessage(modifiedFiles, vaultPath, config)
  const command = createAutomaticCheckpointCommand({
    remoteStatus,
    vaultPath,
    message: draft.message,
  })

  if (!command) {
    return { remoteStatus, status: 'skipped', vaultPath }
  }

  const { action, result } = await executeAutomaticCheckpoint(command)
  return { action, remoteStatus, result, status: 'executed', vaultPath }
}

export function multiRepositoryCheckpointToast(results: RepositoryCheckpointResult[], t: Translator): string {
  const executedCount = results.filter((result) => result.status === 'executed').length
  const failedCount = results.filter((result) => result.status === 'failed').length
  const rejectedCount = results.filter((result) => result.result && isPushRejected(result.result)).length

  if (executedCount === 0) {
    const firstError = results.find((result) => result.status === 'failed')?.error
    return firstError !== undefined ? formatAutoGitFailureToast(firstError, t) : 'Nothing to commit or push'
  }

  const suffixes = []
  if (rejectedCount > 0) suffixes.push(`${rejectedCount} push rejected`)
  if (failedCount > 0) suffixes.push(`${failedCount} failed`)

  const summary = `AutoGit checkpointed ${executedCount} ${executedCount === 1 ? 'repository' : 'repositories'}`
  return suffixes.length > 0 ? `${summary}; ${suffixes.join(', ')}` : summary
}

export async function runCheckpointRefresh({
  loadModifiedFiles,
  resolveRemoteStatusForVaultPath,
  vaultPaths,
}: Pick<CommitFlowConfig, 'loadModifiedFiles' | 'resolveRemoteStatusForVaultPath'> & {
  vaultPaths: string[]
}): Promise<void> {
  await loadModifiedFiles()
  await Promise.all([...new Set(vaultPaths)].map((vaultPath) => resolveRemoteStatusForVaultPath(vaultPath)))
}

export async function finalizeCheckpoint(args: FinalizeCheckpointArgs): Promise<void> {
  const {
        result,
        toastMessage,
        loadModifiedFiles,
        resolveRemoteStatusForVaultPath,
        setToastMessage,
        onPushRejected,
        vaultPaths,
      } = args

      setToastMessage(toastMessage)
      if (isPushRejected(result)) {
        onPushRejected?.()
      }

      await runCheckpointRefresh({
        loadModifiedFiles,
        resolveRemoteStatusForVaultPath,
        vaultPaths,
      })
    }

export async function runSingleRepositoryCheckpoint(
  targetVaultPath: string,
  config: AutomaticCheckpointRunConfig,
): Promise<boolean> {
  const remoteStatus = await config.resolveRemoteStatusForVaultPath(targetVaultPath)
  const modifiedFiles = await loadCheckpointModifiedFiles(targetVaultPath, config)
  const draft = await automaticCheckpointMessage(modifiedFiles, targetVaultPath, config)
  const command = createAutomaticCheckpointCommand({
    remoteStatus,
    vaultPath: targetVaultPath,
    message: draft.message,
  })

  if (!command) {
    config.setToastMessage(nothingToCommitToast(remoteStatus))
    return false
  }

  const { action, result } = await executeAutomaticCheckpoint(command)
  await finalizeCheckpoint({
    result,
    toastMessage: checkpointToastMessage(result, action),
    loadModifiedFiles: config.loadModifiedFiles,
    resolveRemoteStatusForVaultPath: config.resolveRemoteStatusForVaultPath,
    setToastMessage: config.setToastMessage,
    onPushRejected: config.onPushRejected,
    vaultPaths: [targetVaultPath],
  })
  return true
}

export async function checkpointRepositories(
  vaultPaths: string[],
  config: AutomaticCheckpointRunConfig,
): Promise<RepositoryCheckpointResult[]> {
  const results: RepositoryCheckpointResult[] = []
  for (const targetVaultPath of vaultPaths) {
    try {
      results.push(await checkpointRepository(targetVaultPath, config))
    } catch (error) {
      results.push({
        error,
        remoteStatus: null,
        status: 'failed',
        vaultPath: targetVaultPath,
      })
    }
  }
  return results
}

export async function runMultipleRepositoryCheckpoint(
  targetVaultPaths: string[],
  config: AutomaticCheckpointRunConfig,
  t: Translator,
): Promise<boolean> {
  const results = await checkpointRepositories(targetVaultPaths, config)

  if (results.some((result) => result.result && isPushRejected(result.result))) {
    config.onPushRejected?.()
  }

  config.setToastMessage(multiRepositoryCheckpointToast(results, t))
  await runCheckpointRefresh({
    loadModifiedFiles: config.loadModifiedFiles,
    resolveRemoteStatusForVaultPath: config.resolveRemoteStatusForVaultPath,
    vaultPaths: targetVaultPaths,
  })
  return results.some((result) => result.status === 'executed' || result.status === 'failed')
}
