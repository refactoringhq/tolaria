import type { GitRemoteStatus, ModifiedFile } from '../types'
import type { CheckpointOutcome, PushRetryTarget } from '../utils/autoGitWork'
import { trackEvent } from '../lib/telemetry'
import { generateAutomaticCommitMessage } from '../utils/automaticCommitMessage'
import { trackCommitMessageGenerated } from '../lib/productAnalytics'
import { generateCommitMessageDraft } from '../utils/commitMessageDraft'
import type {
  AutomaticCheckpointCommand,
  AutomaticCheckpointContext,
  AutomaticCheckpointOptions,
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
  retryPush,
}: Pick<CommitFlowConfig, 'automaticVaultPaths' | 'vaultPath'> & Pick<AutomaticCheckpointOptions, 'retryPush'>): string[] {
  const paths = uniqueVaultPaths(automaticVaultPaths ?? [])
  const activePaths = paths.length > 0 ? paths : [vaultPath]
  if (!retryPush) return activePaths
  const failedPaths = new Set(retryPush.targets.map(target => target.vaultPath))
  return activePaths.filter(path => failedPaths.has(path))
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

function checkpointOutcome(results: RepositoryCheckpointResult[], retrying: boolean): CheckpointOutcome {
  const retryPush: PushRetryTarget[] = []
  for (const { result, vaultPath, remoteStatus } of results) {
    if (result?.status === 'network_error' && remoteStatus?.hasRemote) {
      retryPush.push({ vaultPath, branch: remoteStatus.branch, upstream: remoteStatus.upstream })
    }
  }
  if (retryPush.length > 0) return { retryPush }
  return retrying || results.some(({ status }) => status !== 'skipped')
}

async function checkpointCommand(
  vaultPath: string,
  remoteStatus: GitRemoteStatus | null,
  config: AutomaticCheckpointRunConfig,
): Promise<AutomaticCheckpointCommand | null> {
  if (config.retryPush) {
    const target = config.retryPush.targets.find(item => item.vaultPath === vaultPath)
    if (!target || !remoteStatus?.hasRemote || remoteStatus.behind !== 0) return null
    if (target.branch !== remoteStatus.branch || target.upstream !== remoteStatus.upstream) return null
    // A delayed retry must never create a commit from edits made in the meantime.
    return createAutomaticCheckpointCommand({ remoteStatus, vaultPath, message: '' })
  }
  const modifiedFiles = await loadCheckpointModifiedFiles(vaultPath, config)
  const draft = await automaticCheckpointMessage(modifiedFiles, vaultPath, config)
  return createAutomaticCheckpointCommand({ remoteStatus, vaultPath, message: draft.message })
}

// A failed commit-and-push can appear as new outgoing work on the next status
// refresh. Don't resubmit the same failed push just because another vault changed.
function alreadyAttempted(status: GitRemoteStatus | null, blocked?: GitRemoteStatus): boolean {
  return Boolean(status && blocked && status.branch === blocked.branch &&
    status.upstream === blocked.upstream && status.ahead <= blocked.ahead)
}

function rememberPushFailure(
  blocked: AutomaticCheckpointRunConfig['blockedPushes'],
  command: AutomaticCheckpointCommand,
  result: ExecutedCheckpoint['result'],
): void {
  const { vaultPath, remoteStatus, action } = command
  if (!blocked || !remoteStatus || ['ok', 'local_only', 'network_error'].includes(result.status)) return
  const ahead = remoteStatus.ahead + (action === 'commit' ? 1 : 0)
  blocked.set(vaultPath, { ...remoteStatus, ahead })
}

export async function checkpointRepository(
  vaultPath: string,
  config: AutomaticCheckpointRunConfig,
): Promise<RepositoryCheckpointResult> {
  const remoteStatus = await config.resolveRemoteStatusForVaultPath(vaultPath)
  const command = await checkpointCommand(vaultPath, remoteStatus, config)

  // Switching vaults or disabling AutoGit can invalidate a retry while status is loading.
  if (!command || (config.retryPush && !config.retryPush.isCurrent())) {
    return { remoteStatus, status: 'skipped', vaultPath }
  }

  const blocked = config.blockedPushes
  if (command.action === 'push_only' && alreadyAttempted(remoteStatus, blocked?.get(vaultPath))) {
    return { remoteStatus, status: 'blocked', vaultPath }
  }
  blocked?.delete(vaultPath)
  const { action, result } = await executeAutomaticCheckpoint(command)
  rememberPushFailure(blocked, command, result)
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
): Promise<CheckpointOutcome> {
  const checkpoint = await checkpointRepository(targetVaultPath, config)
  if (checkpoint.status === 'blocked') return true
  const { action, result, remoteStatus } = checkpoint
  if (!action || !result) {
    if (!config.retryPush) config.setToastMessage(nothingToCommitToast(remoteStatus))
    return Boolean(config.retryPush)
  }

  await finalizeCheckpoint({
    result,
    toastMessage: checkpointToastMessage(result, action),
    loadModifiedFiles: config.loadModifiedFiles,
    resolveRemoteStatusForVaultPath: config.resolveRemoteStatusForVaultPath,
    setToastMessage: config.setToastMessage,
    onPushRejected: config.onPushRejected,
    vaultPaths: [targetVaultPath],
  })
  return checkpointOutcome([checkpoint], Boolean(config.retryPush))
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
): Promise<CheckpointOutcome> {
  const results = await checkpointRepositories(targetVaultPaths, config)

  const nothingRan = results.every(({ status }) => status === 'blocked' || status === 'skipped')
  if (nothingRan && (config.retryPush || results.some(({ status }) => status === 'blocked'))) {
    return checkpointOutcome(results, Boolean(config.retryPush))
  }
  if (results.some((result) => result.result && isPushRejected(result.result))) {
    config.onPushRejected?.()
  }

  config.setToastMessage(multiRepositoryCheckpointToast(results, t))
  await runCheckpointRefresh({
    loadModifiedFiles: config.loadModifiedFiles,
    resolveRemoteStatusForVaultPath: config.resolveRemoteStatusForVaultPath,
    vaultPaths: targetVaultPaths,
  })
  return checkpointOutcome(results, Boolean(config.retryPush))
}
