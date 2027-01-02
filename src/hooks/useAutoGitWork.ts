import { useMemo } from 'react'
import type { GitRemoteStatus, ModifiedFile } from '../types'
import { autoGitWorkSignature, modifiedFileSignature, outgoingCommits } from '../utils/autoGitWork'

interface UseAutoGitWorkOptions {
  activeRemoteStatus: GitRemoteStatus | null
  activeVaultPath: string
  modifiedFiles: ModifiedFile[]
  repositoryPaths: string[]
  remoteStatusForRepository: (path: string) => GitRemoteStatus | null
}

export interface AutoGitWorkState {
  activitySignature: string
  scope: string
  files: ReadonlySet<string>
  outgoing: ReadonlyMap<string, GitRemoteStatus>
}

export function useAutoGitWork({
  activeRemoteStatus,
  activeVaultPath,
  modifiedFiles,
  repositoryPaths,
  remoteStatusForRepository,
}: UseAutoGitWorkOptions): AutoGitWorkState {
  const input = useMemo(() => ({
    activeRemoteStatus,
    activeVaultPath,
    modifiedFiles,
    repositoryPaths,
    remoteStatusForRepository,
  }), [
    activeRemoteStatus,
    activeVaultPath,
    modifiedFiles,
    repositoryPaths,
    remoteStatusForRepository,
  ])

  return useMemo(() => {
    const outgoing = outgoingCommits(input)
    return {
      outgoing,
      activitySignature: autoGitWorkSignature(input, outgoing),
      scope: JSON.stringify([input.activeVaultPath, ...input.repositoryPaths]),
      files: new Set(input.modifiedFiles.map(modifiedFileSignature)),
    }
  }, [input])
}
