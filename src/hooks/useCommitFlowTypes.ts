import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { GitAuthorIdentity, GitPushResult, GitRemoteStatus, ModifiedFile } from '../types'
import type { createTranslator, AppLocale } from '../lib/i18n'
import type { AiTarget } from '../lib/aiTargets'
import type { PushRetryRequest } from '../utils/autoGitWork'

export type CommitMode = 'push' | 'local'

export interface LocalCommitResult {
  status: 'local_only'
  message: string
}

export type CommitResult = GitPushResult | LocalCommitResult
export type CheckpointAction = 'commit' | 'push_only'

export interface AutomaticCheckpointOptions {
  savePendingBeforeCommit?: boolean
  retryPush?: PushRetryRequest
  blockedPushes?: Map<string, GitRemoteStatus>
}

export interface LoadModifiedFilesOptions {
  includeStats?: boolean
}

export interface CommitFlowConfig {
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

export interface VaultPathArgs {
  vaultPath: string
}

export interface CommitArgs extends VaultPathArgs {
  message: string
}

export interface CommitExecutionArgs extends CommitArgs {
  commitMode: CommitMode
}

export interface AutomaticCheckpointContext extends VaultPathArgs {
  remoteStatus: GitRemoteStatus | null
}

export interface AutomaticCheckpointCommand extends AutomaticCheckpointContext {
  action: CheckpointAction
  message?: string
}

export interface ExecutedCheckpoint {
  action: CheckpointAction
  result: CommitResult
}

export interface AuthorIdentityLoaderConfig {
  authorIdentityCacheRef: MutableRefObject<Map<string, GitAuthorIdentity>>
  authorIdentityInFlightRef: MutableRefObject<Map<string, Promise<GitAuthorIdentity>>>
  authorIdentityVaultPathRef: MutableRefObject<string | null>
  setAuthorIdentity: (identity: GitAuthorIdentity | null) => void
}

export interface RepositoryCheckpointResult {
  action?: CheckpointAction
  error?: unknown
  remoteStatus: GitRemoteStatus | null
  result?: CommitResult
  status: 'executed' | 'failed' | 'skipped' | 'blocked'
  vaultPath: string
}

export interface CommitMessageDraftSetters {
  setGeneratedCommitMessage: (message: string) => void
  setGeneratedCommitMessageKey: Dispatch<SetStateAction<number>>
  setGeneratingCommitMessage: (generating: boolean) => void
}

export interface CommitMessageDraftActionConfig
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

export type AutomaticCheckpointRunConfig = Pick<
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
> & Pick<AutomaticCheckpointOptions, 'retryPush' | 'blockedPushes'>

export type FinalizeCheckpointConfig = Pick<
  CommitFlowConfig,
  'loadModifiedFiles' | 'resolveRemoteStatusForVaultPath' | 'setToastMessage' | 'onPushRejected'
>
export type Translator = ReturnType<typeof createTranslator>

export interface FinalizeCheckpointArgs extends FinalizeCheckpointConfig {
  result: CommitResult
  toastMessage: string
  vaultPaths: string[]
}
