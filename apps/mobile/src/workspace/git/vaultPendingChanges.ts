import git from 'isomorphic-git'
import { hasGitWorkingTreeChanges } from './gitWorkingTreeChanges'
import type { GitVaultContext } from './gitVault'

/**
 * True when dropping this checkout would lose work: edits not committed, commits the last known
 * remote tip lacks, or any doubt (detached HEAD, no remote tip, unreadable history).
 * Local only: it trusts refs/remotes/origin/<branch> as left by the last fetch or push.
 */
export async function gitVaultHasPendingChanges(context: GitVaultContext): Promise<boolean> {
  try {
    if (await hasGitWorkingTreeChanges(context)) return true
    const branch = await git.currentBranch(context)
    if (!branch) return true
    const head = await git.resolveRef({ ...context, ref: 'HEAD' })
    const remote = await git.resolveRef({ ...context, ref: `refs/remotes/origin/${branch}` })
    if (head === remote) return false
    // HEAD already inside the remote history means the remote is ahead, not us.
    return !(await git.isDescendent({ ...context, oid: remote, ancestor: head }))
  } catch {
    return true
  }
}
