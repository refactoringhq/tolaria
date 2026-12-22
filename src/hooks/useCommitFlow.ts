import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { GitAuthorIdentity, GitPushResult, GitRemoteStatus, ModifiedFile } from '../types'
import { trackEvent } from '../lib/telemetry'
import { isTauri, mockInvoke } from '../mock-tauri'
import { generateAutomaticCommitMessage } from '../utils/automaticCommitMessage'
import { createTranslator, type AppLocale } from '../lib/i18n'
import type { AiTarget } from '../lib/aiTargets'
import { trackCommitMessageGenerated } from '../lib/productAnalytics'
import { generateCommitMessageDraft } from '../utils/commitMessageDraft'
import { errorMessage } from '../utils/vaultErrors'
import type { CheckpointOutcome, PushRetryTarget } from '../utils/autoGitWork'

export type CommitMode = 'push' | 'local'

interface LocalCommitResult {
  status: 'local_only'
  message: string
}

type CommitResult = GitPushResult | LocalCommitResult
type CheckpointAction = 'commit' | 'push_only'

interface AutomaticCheckpointOptions {
  savePendingBeforeCommit?: boolean
  retryPush?: PushRetryTarget[]
}

interface LoadModifiedFilesOptions {
  includeStats?: boolean
}

interface CommitFlowConfig {
  aiFeaturesEnabled?: boolean
  autoGitAiCommitMessagesEnabled?: boolean
  commitMessageTarget?: AiTarget
  commitMessageTargetReady?: boolean
  savePending: () => Promise<undefined | boolean>
  loadModifiedFiles: () => Promise<void>
  loadModifiedFilesForVaultPath: (vaultPath: string, options?: LoadModifiedFilesOptions) => Promise<ModifiedFile[]>
  resolveRemoteStatusForVaultPath: (vaultPath: string) => Promise<GitRemoteStatus | null>
  setToastMessage: (msg: string | null) => void
  onPushRejected?: () => void
  automaticVaultPaths?: string[]
  locale?: AppLocale
  manualVaultPath?: string
  vaultPath: string
}

interface VaultPathArgs {
  vaultPath: string
}

interface CommitArgs extends VaultPathArgs {
  message: string
}

interface CommitExecutionArgs extends CommitArgs {
  commitMode: CommitMode
}

interface AutomaticCheckpointContext extends VaultPathArgs {
  remoteStatus: GitRemoteStatus | null
}

interface AutomaticCheckpointCommand extends AutomaticCheckpointContext {
  action: CheckpointAction
  message?: string
}

interface ExecutedCheckpoint {
  action: CheckpointAction
  result: CommitResult
}

interface AuthorIdentityLoaderConfig {
  authorIdentityCacheRef: MutableRefObject<Map<string, GitAuthorIdentity>>
  authorIdentityInFlightRef: MutableRefObject<Map<string, Promise<GitAuthorIdentity>>>
  authorIdentityVaultPathRef: MutableRefObject<string | null>
  setAuthorIdentity: (identity: GitAuthorIdentity | null) => void
}

interface RepositoryCheckpointResult {
  action?: CheckpointAction
  error?: unknown
  remoteStatus: GitRemoteStatus | null
  result?: CommitResult
  status: 'executed' | 'failed' | 'skipped'
  vaultPath: string
}

interface CommitMessageDraftSetters {
  setGeneratedCommitMessage: (message: string) => void
  setGeneratedCommitMessageKey: Dispatch<SetStateAction<number>>
  setGeneratingCommitMessage: (generating: boolean) => void
}

interface CommitMessageDraftActionConfig
  extends Pick<
  CommitFlowConfig,
  | 'aiFeaturesEnabled'
  | 'commitMessageTarget'
  | 'commitMessageTargetReady'
  | 'loadModifiedFilesForVaultPath'
  | 'manualVaultPath'
  | 'savePending'
  | 'setToastMessage'
  | 'vaultPath'
    >,
    CommitMessageDraftSetters {
  commitMessageGenerationRef: MutableRefObject<boolean>
  t: Translator
}

type AutomaticCheckpointRunConfig = Pick<
  CommitFlowConfig,
  | 'aiFeaturesEnabled'
  | 'autoGitAiCommitMessagesEnabled'
  | 'commitMessageTarget'
  | 'commitMessageTargetReady'
  | 'loadModifiedFiles'
  | 'loadModifiedFilesForVaultPath'
  | 'onPushRejected'
  | 'resolveRemoteStatusForVaultPath'
  | 'setToastMessage'
  | 'vaultPath'
> & Pick<AutomaticCheckpointOptions, 'retryPush'>

type FinalizeCheckpointConfig = Pick<
  CommitFlowConfig,
  'loadModifiedFiles' | 'resolveRemoteStatusForVaultPath' | 'setToastMessage' | 'onPushRejected'
>
type Translator = ReturnType<typeof createTranslator>

interface FinalizeCheckpointArgs extends FinalizeCheckpointConfig {
  result: CommitResult
  toastMessage: string
  vaultPaths: string[]
}

function commitModeFromRemoteStatus(remoteStatus: GitRemoteStatus | null): CommitMode {
  return remoteStatus?.hasRemote === false ? 'local' : 'push'
}

async function commitLocally({ vaultPath, message }: CommitArgs): Promise<void> {
  if (!isTauri()) {
    await mockInvoke<string>('git_commit', { vaultPath, message })
    return
  }

  await invoke<string>('git_commit', { vaultPath, message })
}

async function loadGitAuthorIdentity({ vaultPath }: VaultPathArgs): Promise<GitAuthorIdentity> {
  if (!isTauri()) {
    return mockInvoke<GitAuthorIdentity>('git_author_identity', { vaultPath })
  }

  return invoke<GitAuthorIdentity>('git_author_identity', { vaultPath })
}

function cachedGitAuthorIdentity({
  authorIdentityCacheRef,
  authorIdentityInFlightRef,
  vaultPath,
}: Pick<AuthorIdentityLoaderConfig, 'authorIdentityCacheRef' | 'authorIdentityInFlightRef'> & VaultPathArgs) {
  const cachedIdentity = authorIdentityCacheRef.current.get(vaultPath)
  if (cachedIdentity) return Promise.resolve(cachedIdentity)

  const inFlightIdentity = authorIdentityInFlightRef.current.get(vaultPath)
  if (inFlightIdentity) return inFlightIdentity

  const request = loadGitAuthorIdentity({ vaultPath })
    .then((identity) => {
    authorIdentityCacheRef.current.set(vaultPath, identity)
    return identity
    })
    .finally(() => {
    authorIdentityInFlightRef.current.delete(vaultPath)
  })
  authorIdentityInFlightRef.current.set(vaultPath, request)
  return request
}

async function pushCommittedChanges({ vaultPath }: VaultPathArgs): Promise<GitPushResult> {
  if (!isTauri()) {
    return mockInvoke<GitPushResult>('git_push', { vaultPath })
  }

  return invoke<GitPushResult>('git_push', { vaultPath })
}

async function loadFileDiff({ vaultPath, path }: VaultPathArgs & { path: string }): Promise<string> {
  const args = { path, vaultPath }
  if (!isTauri()) return mockInvoke<string>('get_file_diff', args)
  return invoke<string>('get_file_diff', args)
}

async function executeCommitAction({ vaultPath, message, commitMode }: CommitExecutionArgs): Promise<CommitResult> {
  await commitLocally({ vaultPath, message })
  if (commitMode === 'local') {
    return {
      status: 'local_only',
      message: 'Committed locally (no remote configured)',
    }
  }

  return pushCommittedChanges({ vaultPath })
}

function commitToastMessage(result: CommitResult): string {
  if (result.status === 'ok') return 'Committed and pushed'
  if (result.status === 'local_only') return result.message
  if (result.status === 'rejected') return 'Committed, but push rejected — remote has new commits. Pull first.'
  return result.message
}

function isPushRejected(result: CommitResult): boolean {
  return result.status === 'rejected'
}

function isMissingGitAuthorIdentityError(message: string): boolean {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('author identity unknown') ||
    normalized.includes('please tell me who you are') ||
    normalized.includes('unable to auto-detect email address') ||
    (normalized.includes('user.email') && normalized.includes('not set')) ||
    (normalized.includes('user.name') && normalized.includes('not set'))
  )
}

function formatCommitFailureToast(error: unknown, t: Translator): string {
  const message = errorMessage(error)
  if (isMissingGitAuthorIdentityError(message)) return t('git.toast.missingAuthor')
  return t('git.toast.commitFailed', { error: message })
}

function formatAutoGitFailureToast(error: unknown, t: Translator): string {
  const message = errorMessage(error)
  if (isMissingGitAuthorIdentityError(message)) return t('git.toast.missingAuthor')
  return t('git.toast.autoGitFailed', { error: message })
}

function shouldRetryPush(remoteStatus: GitRemoteStatus | null): boolean {
  return remoteStatus?.hasRemote === true && remoteStatus.ahead > 0
}

function nothingToCommitToast(remoteStatus: GitRemoteStatus | null): string {
  return remoteStatus?.hasRemote === false ? 'Nothing to commit' : 'Nothing to commit or push'
}

function checkpointToastMessage(result: CommitResult, action: CheckpointAction): string {
  if (action === 'push_only') {
    if (result.status === 'ok') return 'Pushed committed changes'
    if (result.status === 'rejected') return 'Push rejected — remote has new commits. Pull first.'
    return result.message
  }

  return commitToastMessage(result)
}

function createAutomaticCheckpointCommand({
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

async function executeAutomaticCheckpoint(command: AutomaticCheckpointCommand): Promise<ExecutedCheckpoint> {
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

function uniqueVaultPaths(paths: string[]): string[] {
  const seen = new Set<string>()
  return paths.filter((path) => {
    const trimmed = path.trim()
    if (!trimmed || seen.has(trimmed)) return false
    seen.add(trimmed)
    return true
  })
}

function checkpointVaultPaths({
  automaticVaultPaths,
  vaultPath,
}: Pick<CommitFlowConfig, 'automaticVaultPaths' | 'vaultPath'>): string[] {
  const configuredPaths = automaticVaultPaths && automaticVaultPaths.length > 0 ? automaticVaultPaths : [vaultPath]
  const paths = uniqueVaultPaths(configuredPaths)
  return paths.length > 0 ? paths : [vaultPath]
}

function checkpointLoadOptions(config: Pick<CommitFlowConfig, 'autoGitAiCommitMessagesEnabled'>) {
  return config.autoGitAiCommitMessagesEnabled === true ? { includeStats: true } : undefined
}

function loadCheckpointModifiedFiles(
  vaultPath: string,
  config: Pick<CommitFlowConfig, 'autoGitAiCommitMessagesEnabled' | 'loadModifiedFilesForVaultPath'>,
) {
  const options = checkpointLoadOptions(config)
  return options
    ? config.loadModifiedFilesForVaultPath(vaultPath, options)
    : config.loadModifiedFilesForVaultPath(vaultPath)
}

async function automaticCheckpointMessage(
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
    const target = config.retryPush.find(item => item.vaultPath === vaultPath)
    if (!target || !remoteStatus?.hasRemote || remoteStatus.behind !== 0) return null
    if (target.branch !== remoteStatus.branch || target.upstream !== remoteStatus.upstream) return null
    // A delayed retry must never create a commit from edits made in the meantime.
    return createAutomaticCheckpointCommand({ remoteStatus, vaultPath, message: '' })
  }
  const modifiedFiles = await loadCheckpointModifiedFiles(vaultPath, config)
  const draft = await automaticCheckpointMessage(modifiedFiles, vaultPath, config)
  return createAutomaticCheckpointCommand({ remoteStatus, vaultPath, message: draft.message })
}

async function checkpointRepository(
  vaultPath: string,
  config: AutomaticCheckpointRunConfig,
): Promise<RepositoryCheckpointResult> {
  const remoteStatus = await config.resolveRemoteStatusForVaultPath(vaultPath)
  const command = await checkpointCommand(vaultPath, remoteStatus, config)

  if (!command) {
    return { remoteStatus, status: 'skipped', vaultPath }
  }

  const { action, result } = await executeAutomaticCheckpoint(command)
  return { action, remoteStatus, result, status: 'executed', vaultPath }
}

function multiRepositoryCheckpointToast(results: RepositoryCheckpointResult[], t: Translator): string {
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

async function runCheckpointRefresh({
  loadModifiedFiles,
  resolveRemoteStatusForVaultPath,
  vaultPaths,
}: Pick<CommitFlowConfig, 'loadModifiedFiles' | 'resolveRemoteStatusForVaultPath'> & {
  vaultPaths: string[]
}): Promise<void> {
  await loadModifiedFiles()
  await Promise.all([...new Set(vaultPaths)].map((vaultPath) => resolveRemoteStatusForVaultPath(vaultPath)))
}

async function finalizeCheckpoint(args: FinalizeCheckpointArgs): Promise<void> {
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

    async function runSingleRepositoryCheckpoint(
      targetVaultPath: string,
      config: AutomaticCheckpointRunConfig,
    ): Promise<CheckpointOutcome> {
      const checkpoint = await checkpointRepository(targetVaultPath, config)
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

    async function checkpointRepositories(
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

    async function runMultipleRepositoryCheckpoint(
      targetVaultPaths: string[],
      config: AutomaticCheckpointRunConfig,
      t: Translator,
    ): Promise<CheckpointOutcome> {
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
      return checkpointOutcome(results, Boolean(config.retryPush))
    }

    function useAutomaticCheckpointAction(
      options: CommitFlowConfig & {
        checkpointInFlightRef: MutableRefObject<boolean>
        t: Translator
      },
    ) {
      const { aiFeaturesEnabled, autoGitAiCommitMessagesEnabled, commitMessageTarget, commitMessageTargetReady, checkpointInFlightRef, savePending, loadModifiedFiles, loadModifiedFilesForVaultPath, resolveRemoteStatusForVaultPath, setToastMessage, onPushRejected, automaticVaultPaths, vaultPath, t } = options
  return useCallback(
    async ({ savePendingBeforeCommit = false, retryPush }: AutomaticCheckpointOptions = {}): Promise<CheckpointOutcome> => {
    if (checkpointInFlightRef.current) return false
    checkpointInFlightRef.current = true

    try {
      if (savePendingBeforeCommit) {
        await savePending()
      }

      const activePaths = checkpointVaultPaths({ automaticVaultPaths, vaultPath })
      const targetVaultPaths = retryPush
        ? activePaths.filter(path => retryPush.some(target => target.vaultPath === path))
        : activePaths
      if (targetVaultPaths.length === 0) return true
      const runConfig = {
        retryPush,
        aiFeaturesEnabled,
        autoGitAiCommitMessagesEnabled,
        commitMessageTarget,
        commitMessageTargetReady,
        loadModifiedFiles,
        loadModifiedFilesForVaultPath,
        onPushRejected,
        resolveRemoteStatusForVaultPath,
        setToastMessage,
        vaultPath,
      }
      return await (targetVaultPaths.length === 1
        ? runSingleRepositoryCheckpoint(targetVaultPaths[0], runConfig)
        : runMultipleRepositoryCheckpoint(targetVaultPaths, runConfig, t))
    } catch (err) {
      console.error('Commit failed:', err)
      setToastMessage(formatCommitFailureToast(err, t))
      return true
    } finally {
      checkpointInFlightRef.current = false
    }
    },
    [
    automaticVaultPaths,
    aiFeaturesEnabled,
    autoGitAiCommitMessagesEnabled,
    checkpointInFlightRef,
    commitMessageTarget,
    commitMessageTargetReady,
    loadModifiedFiles,
    loadModifiedFilesForVaultPath,
    onPushRejected,
    resolveRemoteStatusForVaultPath,
    savePending,
    setToastMessage,
    t,
    vaultPath,
    ],
  )
}

function useManualCommitPushAction(
  options: Pick<
  CommitFlowConfig,
  | 'savePending'
  | 'loadModifiedFiles'
  | 'resolveRemoteStatusForVaultPath'
  | 'setToastMessage'
  | 'onPushRejected'
  | 'manualVaultPath'
  | 'vaultPath'
> & {
  checkpointInFlightRef: MutableRefObject<boolean>
  setShowCommitDialog: (open: boolean) => void
  t: Translator
  },
) {
  const { checkpointInFlightRef, savePending, loadModifiedFiles, resolveRemoteStatusForVaultPath, setToastMessage, onPushRejected, manualVaultPath, vaultPath, setShowCommitDialog, t } = options
  return useCallback(
    async (message: string) => {
    setShowCommitDialog(false)
    if (checkpointInFlightRef.current) return
    checkpointInFlightRef.current = true

    try {
      await savePending()
      const targetVaultPath = manualVaultPath || vaultPath
      const remoteStatus = await resolveRemoteStatusForVaultPath(targetVaultPath)
      const result = await executeCommitAction({
        vaultPath: targetVaultPath,
        message,
        commitMode: commitModeFromRemoteStatus(remoteStatus),
      })

      trackEvent('commit_made')
      await finalizeCheckpoint({
        result,
        toastMessage: commitToastMessage(result),
        loadModifiedFiles,
        resolveRemoteStatusForVaultPath,
        setToastMessage,
        onPushRejected,
        vaultPaths: [targetVaultPath],
      })
    } catch (err) {
      console.error('Commit failed:', err)
      setToastMessage(formatCommitFailureToast(err, t))
    } finally {
      checkpointInFlightRef.current = false
    }
    },
    [
    checkpointInFlightRef,
    loadModifiedFiles,
    manualVaultPath,
    onPushRejected,
    resolveRemoteStatusForVaultPath,
    savePending,
    setShowCommitDialog,
    setToastMessage,
    t,
    vaultPath,
    ],
  )
}

function draftToastKey(source: 'ai_model' | 'fallback') {
  return source === 'ai_model' ? 'git.commitMessage.generatedAi' : 'git.commitMessage.generatedFallback'
}

async function runCommitMessageDraftAction(options: CommitMessageDraftActionConfig): Promise<string> {
  const { aiFeaturesEnabled, commitMessageGenerationRef, commitMessageTarget, commitMessageTargetReady, loadModifiedFilesForVaultPath, manualVaultPath, savePending, setGeneratedCommitMessage, setGeneratedCommitMessageKey, setGeneratingCommitMessage, setToastMessage, t, vaultPath } = options
  if (commitMessageGenerationRef.current) return ''
  commitMessageGenerationRef.current = true
  setGeneratingCommitMessage(true)

  try {
    await savePending()
    const targetVaultPath = manualVaultPath || vaultPath
    const files = await loadModifiedFilesForVaultPath(targetVaultPath, {
      includeStats: true,
    })
    if (files.length === 0) {
      setToastMessage(t('git.commitMessage.noChanges'))
      return ''
    }

    const result = await generateCommitMessageDraft({
      aiFeaturesEnabled,
      files,
      loadFileDiff: (file) =>
        loadFileDiff({
          path: file.path,
          vaultPath: file.vaultPath ?? targetVaultPath,
        }),
      target: commitMessageTarget,
      targetReady: commitMessageTargetReady,
    })
    if (!result.message) {
      setToastMessage(t('git.commitMessage.noChanges'))
      return ''
    }

    setGeneratedCommitMessage(result.message)
    setGeneratedCommitMessageKey((key) => key + 1)
    trackCommitMessageGenerated({
      aiAttempted: result.aiAttempted,
      fileCount: result.fileCount,
      source: result.source,
    })
    setToastMessage(t(draftToastKey(result.source)))
    return result.message
  } catch (err) {
    console.error('Commit message generation failed:', err)
    setToastMessage(t('git.commitMessage.failed'))
    return ''
  } finally {
    commitMessageGenerationRef.current = false
    setGeneratingCommitMessage(false)
  }
}

function useCommitMessageDraftAction(config: CommitMessageDraftActionConfig) {
  const {
        aiFeaturesEnabled,
        commitMessageGenerationRef,
        commitMessageTarget,
        commitMessageTargetReady,
        loadModifiedFilesForVaultPath,
        manualVaultPath,
        savePending,
        setGeneratedCommitMessage,
        setGeneratedCommitMessageKey,
        setGeneratingCommitMessage,
        setToastMessage,
        t,
        vaultPath,
      } = config

      return useCallback(
        () =>
          runCommitMessageDraftAction({
        aiFeaturesEnabled,
        commitMessageGenerationRef,
        commitMessageTarget,
        commitMessageTargetReady,
        loadModifiedFilesForVaultPath,
        manualVaultPath,
        savePending,
        setGeneratedCommitMessage,
        setGeneratedCommitMessageKey,
        setGeneratingCommitMessage,
        setToastMessage,
        t,
        vaultPath,
          }),
        [
        aiFeaturesEnabled,
        commitMessageGenerationRef,
        commitMessageTarget,
        commitMessageTargetReady,
        loadModifiedFilesForVaultPath,
        manualVaultPath,
        savePending,
        setGeneratedCommitMessage,
        setGeneratedCommitMessageKey,
        setGeneratingCommitMessage,
        setToastMessage,
        t,
        vaultPath,
        ],
      )
    }

    function useCommitModeRefresh({
      commitModeVaultPathRef,
      loadAuthorIdentityForVaultPath,
      manualVaultPath,
      resolveRemoteStatusForVaultPath,
      setCommitMode,
      showCommitDialog,
      vaultPath,
    }: Pick<CommitFlowConfig, 'manualVaultPath' | 'resolveRemoteStatusForVaultPath' | 'vaultPath'> & {
      commitModeVaultPathRef: MutableRefObject<string | null>
      loadAuthorIdentityForVaultPath: (vaultPath: string) => void
      setCommitMode: (mode: CommitMode) => void
      showCommitDialog: boolean
    }) {
      useEffect(() => {
        if (!showCommitDialog) return

        let cancelled = false
        const targetVaultPath = manualVaultPath || vaultPath
        loadAuthorIdentityForVaultPath(targetVaultPath)
        if (commitModeVaultPathRef.current === targetVaultPath) return

        void resolveRemoteStatusForVaultPath(targetVaultPath).then((remoteStatus) => {
          if (cancelled) return
          commitModeVaultPathRef.current = targetVaultPath
          setCommitMode(commitModeFromRemoteStatus(remoteStatus))
        })

        return () => {
          cancelled = true
        }
      }, [
        commitModeVaultPathRef,
        loadAuthorIdentityForVaultPath,
        manualVaultPath,
        resolveRemoteStatusForVaultPath,
        setCommitMode,
        showCommitDialog,
        vaultPath,
      ])
    }

    function useOpenCommitDialog(
      options: Pick<
      CommitFlowConfig,
      | 'loadModifiedFiles'
      | 'manualVaultPath'
      | 'resolveRemoteStatusForVaultPath'
      | 'savePending'
      | 'setToastMessage'
      | 'vaultPath'
    > & {
      dialogOpeningRef: MutableRefObject<boolean>
      commitModeVaultPathRef: MutableRefObject<string | null>
      loadAuthorIdentityForVaultPath: (vaultPath: string) => void
      setCommitMode: (mode: CommitMode) => void
      setDialogOpening: (opening: boolean) => void
      setShowCommitDialog: (open: boolean) => void
      },
    ) {
      const { dialogOpeningRef, commitModeVaultPathRef, loadAuthorIdentityForVaultPath, loadModifiedFiles, manualVaultPath, resolveRemoteStatusForVaultPath, savePending, setCommitMode, setDialogOpening, setShowCommitDialog, setToastMessage, vaultPath } = options
  return useCallback(async () => {
    if (dialogOpeningRef.current) return
    dialogOpeningRef.current = true
    setDialogOpening(true)

    try {
      await savePending()
      await loadModifiedFiles()
      const targetVaultPath = manualVaultPath || vaultPath
      const remoteStatus = await resolveRemoteStatusForVaultPath(targetVaultPath)
      commitModeVaultPathRef.current = targetVaultPath
      setCommitMode(commitModeFromRemoteStatus(remoteStatus))
      setShowCommitDialog(true)
      loadAuthorIdentityForVaultPath(targetVaultPath)
    } catch (err) {
      console.error('Commit dialog failed:', err)
      setToastMessage(`Commit dialog failed: ${errorMessage(err)}`)
    } finally {
      dialogOpeningRef.current = false
      setDialogOpening(false)
    }
  }, [
    commitModeVaultPathRef,
    dialogOpeningRef,
    loadAuthorIdentityForVaultPath,
    loadModifiedFiles,
    manualVaultPath,
    resolveRemoteStatusForVaultPath,
    savePending,
    setCommitMode,
    setDialogOpening,
    setShowCommitDialog,
    setToastMessage,
    vaultPath,
  ])
}

function useCommitFlowState(locale: AppLocale | undefined) {
  const [showCommitDialog, setShowCommitDialog] = useState(false)
  const [commitMode, setCommitMode] = useState<CommitMode>('push')
  const [authorIdentity, setAuthorIdentity] = useState<GitAuthorIdentity | null>(null)
  const [isOpeningCommitDialog, setOpeningCommitDialog] = useState(false)
  const [generatedCommitMessage, setGeneratedCommitMessage] = useState('')
  const [generatedCommitMessageKey, setGeneratedCommitMessageKey] = useState(0)
  const [isGeneratingCommitMessage, setGeneratingCommitMessage] = useState(false)
  const checkpointInFlightRef = useRef(false)
  const dialogOpeningRef = useRef(false)
  const commitMessageGenerationRef = useRef(false)
  const commitModeVaultPathRef = useRef<string | null>(null)
  const authorIdentityCacheRef = useRef(new Map<string, GitAuthorIdentity>())
  const authorIdentityInFlightRef = useRef(new Map<string, Promise<GitAuthorIdentity>>())
  const authorIdentityVaultPathRef = useRef<string | null>(null)
  const t = useMemo(() => createTranslator(locale), [locale])
  const loadAuthorIdentityForVaultPath = useCallback((targetVaultPath: string) => {
    authorIdentityVaultPathRef.current = targetVaultPath

    const cachedIdentity = authorIdentityCacheRef.current.get(targetVaultPath)
    setAuthorIdentity(cachedIdentity ?? null)
    if (cachedIdentity) return

    void cachedGitAuthorIdentity({
      authorIdentityCacheRef,
      authorIdentityInFlightRef,
      vaultPath: targetVaultPath,
    })
      .then((identity) => {
      if (authorIdentityVaultPathRef.current === targetVaultPath) setAuthorIdentity(identity)
      })
      .catch((err) => {
      console.error('Git author identity failed:', err)
      if (authorIdentityVaultPathRef.current === targetVaultPath) setAuthorIdentity(null)
    })
  }, [])

  return {
    authorIdentity,
    checkpointInFlightRef,
    commitMessageGenerationRef,
    commitMode,
    commitModeVaultPathRef,
    dialogOpeningRef,
    generatedCommitMessage,
    generatedCommitMessageKey,
    isGeneratingCommitMessage,
    isOpeningCommitDialog,
    loadAuthorIdentityForVaultPath,
    setCommitMode,
    setGeneratedCommitMessage,
    setGeneratedCommitMessageKey,
    setGeneratingCommitMessage,
    setOpeningCommitDialog,
    setShowCommitDialog,
    showCommitDialog,
    t,
  }
}

type CommitFlowState = ReturnType<typeof useCommitFlowState>

function useCommitDialogOpenAction(options: CommitFlowConfig, state: CommitFlowState) {
  return useOpenCommitDialog({
    dialogOpeningRef: state.dialogOpeningRef,
    commitModeVaultPathRef: state.commitModeVaultPathRef,
    loadAuthorIdentityForVaultPath: state.loadAuthorIdentityForVaultPath,
    loadModifiedFiles: options.loadModifiedFiles,
    manualVaultPath: options.manualVaultPath,
    resolveRemoteStatusForVaultPath: options.resolveRemoteStatusForVaultPath,
    savePending: options.savePending,
    setCommitMode: state.setCommitMode,
    setDialogOpening: state.setOpeningCommitDialog,
    setShowCommitDialog: state.setShowCommitDialog,
    setToastMessage: options.setToastMessage,
    vaultPath: options.vaultPath,
  })
}

function useCheckpointActions(options: CommitFlowConfig, state: CommitFlowState) {
  const runAutomaticCheckpoint = useAutomaticCheckpointAction({
    checkpointInFlightRef: state.checkpointInFlightRef,
    aiFeaturesEnabled: options.aiFeaturesEnabled,
    autoGitAiCommitMessagesEnabled: options.autoGitAiCommitMessagesEnabled,
    commitMessageTarget: options.commitMessageTarget,
    commitMessageTargetReady: options.commitMessageTargetReady,
    savePending: options.savePending,
    loadModifiedFiles: options.loadModifiedFiles,
    loadModifiedFilesForVaultPath: options.loadModifiedFilesForVaultPath,
    resolveRemoteStatusForVaultPath: options.resolveRemoteStatusForVaultPath,
    setToastMessage: options.setToastMessage,
    onPushRejected: options.onPushRejected,
    automaticVaultPaths: options.automaticVaultPaths,
    vaultPath: options.vaultPath,
    t: state.t,
  })

  const handleCommitPush = useManualCommitPushAction({
    checkpointInFlightRef: state.checkpointInFlightRef,
    savePending: options.savePending,
    loadModifiedFiles: options.loadModifiedFiles,
    resolveRemoteStatusForVaultPath: options.resolveRemoteStatusForVaultPath,
    setToastMessage: options.setToastMessage,
    onPushRejected: options.onPushRejected,
    manualVaultPath: options.manualVaultPath,
    vaultPath: options.vaultPath,
    setShowCommitDialog: state.setShowCommitDialog,
    t: state.t,
  })

  return { handleCommitPush, runAutomaticCheckpoint }
}

function useCommitMessageDialogActions(
  options: CommitFlowConfig,
  state: CommitFlowState,
  openCommitDialog: () => Promise<void>,
) {
  const { setShowCommitDialog } = state
  const generateCommitMessageForDialog = useCommitMessageDraftAction({
    aiFeaturesEnabled: options.aiFeaturesEnabled,
    commitMessageGenerationRef: state.commitMessageGenerationRef,
    commitMessageTarget: options.commitMessageTarget,
    commitMessageTargetReady: options.commitMessageTargetReady,
    loadModifiedFilesForVaultPath: options.loadModifiedFilesForVaultPath,
    manualVaultPath: options.manualVaultPath,
    savePending: options.savePending,
    setGeneratedCommitMessage: state.setGeneratedCommitMessage,
    setGeneratedCommitMessageKey: state.setGeneratedCommitMessageKey,
    setGeneratingCommitMessage: state.setGeneratingCommitMessage,
    setToastMessage: options.setToastMessage,
    t: state.t,
    vaultPath: options.vaultPath,
  })

  const openCommitDialogWithGeneratedMessage = useCallback(async () => {
    await openCommitDialog()
    await generateCommitMessageForDialog()
  }, [generateCommitMessageForDialog, openCommitDialog])

  useCommitModeRefresh({
    commitModeVaultPathRef: state.commitModeVaultPathRef,
    loadAuthorIdentityForVaultPath: state.loadAuthorIdentityForVaultPath,
    manualVaultPath: options.manualVaultPath,
    resolveRemoteStatusForVaultPath: options.resolveRemoteStatusForVaultPath,
    setCommitMode: state.setCommitMode,
    showCommitDialog: state.showCommitDialog,
    vaultPath: options.vaultPath,
  })

  const closeCommitDialog = useCallback(() => setShowCommitDialog(false), [setShowCommitDialog])
  return { closeCommitDialog, generateCommitMessageForDialog, openCommitDialogWithGeneratedMessage }
}

function useCommitFlowActions(options: CommitFlowConfig, state: CommitFlowState) {
  const openCommitDialog = useCommitDialogOpenAction(options, state)
  const checkpointActions = useCheckpointActions(options, state)
  const messageActions = useCommitMessageDialogActions(options, state, openCommitDialog)

  return { openCommitDialog, ...checkpointActions, ...messageActions }
}

/** Manages the commit dialog state and the save→commit→push/local flow. */
export function useCommitFlow(options: CommitFlowConfig) {
  const state = useCommitFlowState(options.locale)
  const actions = useCommitFlowActions(options, state)

  return {
    showCommitDialog: state.showCommitDialog,
    commitMode: state.commitMode,
    authorIdentity: state.authorIdentity,
    isOpeningCommitDialog: state.isOpeningCommitDialog,
    generatedCommitMessage: state.generatedCommitMessage,
    generatedCommitMessageKey: state.generatedCommitMessageKey,
    isGeneratingCommitMessage: state.isGeneratingCommitMessage,
    ...actions,
  }
}
