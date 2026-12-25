import { invoke } from '@tauri-apps/api/core'
import type { GitAuthorIdentity, GitPushResult, GitRemoteStatus } from '../types'
import { isTauri, mockInvoke } from '../mock-tauri'
import { errorMessage } from '../utils/vaultErrors'
import type {
  AuthorIdentityLoaderConfig,
  CheckpointAction,
  CommitArgs,
  CommitExecutionArgs,
  CommitMode,
  CommitResult,
  Translator,
  VaultPathArgs,
} from './useCommitFlowTypes'

export function commitModeFromRemoteStatus(remoteStatus: GitRemoteStatus | null): CommitMode {
  return remoteStatus?.hasRemote === false ? 'local' : 'push'
}

export async function commitLocally({ vaultPath, message }: CommitArgs): Promise<void> {
  if (!isTauri()) {
    await mockInvoke<string>('git_commit', { vaultPath, message })
    return
  }

  await invoke<string>('git_commit', { vaultPath, message })
}

export async function loadGitAuthorIdentity({ vaultPath }: VaultPathArgs): Promise<GitAuthorIdentity> {
  if (!isTauri()) {
    return mockInvoke<GitAuthorIdentity>('git_author_identity', { vaultPath })
  }

  return invoke<GitAuthorIdentity>('git_author_identity', { vaultPath })
}

export function cachedGitAuthorIdentity({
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

export async function pushCommittedChanges({ vaultPath }: VaultPathArgs): Promise<GitPushResult> {
  if (!isTauri()) {
    return mockInvoke<GitPushResult>('git_push', { vaultPath })
  }

  return invoke<GitPushResult>('git_push', { vaultPath })
}

export async function loadFileDiff({ vaultPath, path }: VaultPathArgs & { path: string }): Promise<string> {
  const args = { path, vaultPath }
  if (!isTauri()) return mockInvoke<string>('get_file_diff', args)
  return invoke<string>('get_file_diff', args)
}

export async function executeCommitAction({ vaultPath, message, commitMode }: CommitExecutionArgs): Promise<CommitResult> {
  await commitLocally({ vaultPath, message })
  if (commitMode === 'local') {
    return {
      status: 'local_only',
      message: 'Committed locally (no remote configured)',
    }
  }

  return pushCommittedChanges({ vaultPath })
}

export function commitToastMessage(result: CommitResult): string {
  if (result.status === 'ok') return 'Committed and pushed'
  if (result.status === 'local_only') return result.message
  if (result.status === 'rejected') return 'Committed, but push rejected — remote has new commits. Pull first.'
  return result.message
}

export function isPushRejected(result: CommitResult): boolean {
  return result.status === 'rejected'
}

export function isMissingGitAuthorIdentityError(message: string): boolean {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('author identity unknown') ||
    normalized.includes('please tell me who you are') ||
    normalized.includes('unable to auto-detect email address') ||
    (normalized.includes('user.email') && normalized.includes('not set')) ||
    (normalized.includes('user.name') && normalized.includes('not set'))
  )
}

export function formatCommitFailureToast(error: unknown, t: Translator): string {
  const message = errorMessage(error)
  if (isMissingGitAuthorIdentityError(message)) return t('git.toast.missingAuthor')
  return t('git.toast.commitFailed', { error: message })
}

export function formatAutoGitFailureToast(error: unknown, t: Translator): string {
  const message = errorMessage(error)
  if (isMissingGitAuthorIdentityError(message)) return t('git.toast.missingAuthor')
  return t('git.toast.autoGitFailed', { error: message })
}

export function shouldRetryPush(remoteStatus: GitRemoteStatus | null): boolean {
  return remoteStatus?.hasRemote === true && remoteStatus.ahead > 0
}

export function nothingToCommitToast(remoteStatus: GitRemoteStatus | null): string {
  return remoteStatus?.hasRemote === false ? 'Nothing to commit' : 'Nothing to commit or push'
}

export function checkpointToastMessage(result: CommitResult, action: CheckpointAction): string {
  if (action === 'push_only') {
    if (result.status === 'ok') return 'Pushed committed changes'
    if (result.status === 'rejected') return 'Push rejected — remote has new commits. Pull first.'
    return result.message
  }

  return commitToastMessage(result)
}
