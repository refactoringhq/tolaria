import type { CheckpointOutcome } from './autoGitWork'

type RunAutomaticCheckpoint = (options?: { savePendingBeforeCommit?: boolean }) => Promise<CheckpointOutcome>
type OpenCommitDialog = () => Promise<void>

interface CommitEntryActionConfig {
  autoGitEnabled: boolean
  openCommitDialog: OpenCommitDialog
  runAutomaticCheckpoint: RunAutomaticCheckpoint
}

export function triggerCommitEntryAction({
  autoGitEnabled,
  openCommitDialog,
  runAutomaticCheckpoint,
}: CommitEntryActionConfig): void {
  if (autoGitEnabled) {
    void runAutomaticCheckpoint({ savePendingBeforeCommit: true })
    return
  }

  void openCommitDialog()
}
