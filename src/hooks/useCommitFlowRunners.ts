import type { MutableRefObject } from 'react'
import { trackEvent } from '../lib/telemetry'
import { trackCommitMessageGenerated } from '../lib/productAnalytics'
import { generateCommitMessageDraft } from '../utils/commitMessageDraft'
import type { CommitFlowConfig, CommitMessageDraftActionConfig, Translator } from './useCommitFlowTypes'
import {
  commitModeFromRemoteStatus,
  commitToastMessage,
  executeCommitAction,
  formatCommitFailureToast,
  loadFileDiff,
} from './useCommitFlowGit'
import { finalizeCheckpoint } from './useCommitFlowCheckpoint'

export type ManualCommitPushConfig = Pick<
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
}

export async function commitAndFinalizeManualCheckpoint(options: ManualCommitPushConfig, message: string) {
  const { savePending, loadModifiedFiles, resolveRemoteStatusForVaultPath, setToastMessage, onPushRejected, manualVaultPath, vaultPath } = options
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
}

export async function runManualCommitPush(options: ManualCommitPushConfig, message: string) {
  const { checkpointInFlightRef, setToastMessage, setShowCommitDialog, t } = options
  setShowCommitDialog(false)
  if (checkpointInFlightRef.current) return
  checkpointInFlightRef.current = true

  try {
    await commitAndFinalizeManualCheckpoint(options, message)
  } catch (err) {
    console.error('Commit failed:', err)
    setToastMessage(formatCommitFailureToast(err, t))
  } finally {
    checkpointInFlightRef.current = false
  }
}

function draftToastKey(source: 'ai_model' | 'fallback') {
  return source === 'ai_model' ? 'git.commitMessage.generatedAi' : 'git.commitMessage.generatedFallback'
}

export async function runCommitMessageDraftAction(options: CommitMessageDraftActionConfig): Promise<string> {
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
