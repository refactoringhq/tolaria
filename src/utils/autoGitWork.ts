import type { GitRemoteStatus, ModifiedFile } from '../types'

export interface PushRetryTarget {
  vaultPath: string
  branch: string
  upstream?: string | null
}

export interface PushRetryRequest {
  targets: PushRetryTarget[]
  isCurrent: () => boolean
}

export type CheckpointOutcome = boolean | { retryPush: PushRetryTarget[] }

interface AutoGitWorkInput {
  activeRemoteStatus?: GitRemoteStatus | null
  activeVaultPath: string
  modifiedFiles: ModifiedFile[]
  repositoryPaths: string[]
  remoteStatusForRepository: (path: string) => GitRemoteStatus | null
}

function isOutgoing(status: GitRemoteStatus | null | undefined): status is GitRemoteStatus {
  return status?.hasRemote === true && status.ahead > 0
}

export function modifiedFileSignature(file: ModifiedFile): string {
  return `${file.vaultPath ?? ''}:${file.relativePath}:${file.status}`
}

export function outgoingCommits(input: AutoGitWorkInput): Map<string, GitRemoteStatus> {
  const outgoing = new Map<string, GitRemoteStatus>()
  for (const path of input.repositoryPaths) {
    const status = input.remoteStatusForRepository(path)
    if (isOutgoing(status)) outgoing.set(path, status)
  }
  if (isOutgoing(input.activeRemoteStatus) && !input.repositoryPaths.includes(input.activeVaultPath)) {
    outgoing.set(input.activeVaultPath, input.activeRemoteStatus)
  }
  return outgoing
}

export function autoGitWorkSignature(input: AutoGitWorkInput, outgoing = outgoingCommits(input)): string {
  return [
    ...input.modifiedFiles.map(modifiedFileSignature),
    ...Array.from(outgoing, ([path, status]) => `${path}:${status.ahead}`),
  ].sort().join('|')
}

export function hasAutoGitWork(input: AutoGitWorkInput): boolean {
  return autoGitWorkSignature(input).length > 0
}
