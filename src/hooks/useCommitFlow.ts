import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import type { CheckpointOutcome } from '../utils/autoGitWork'
import type { GitAuthorIdentity } from '../types'
import { createTranslator, type AppLocale } from '../lib/i18n'
import { errorMessage } from '../utils/vaultErrors'
import type {
  AutomaticCheckpointOptions,
  CommitFlowConfig,
  CommitMessageDraftActionConfig,
  CommitMode,
  Translator,
} from './useCommitFlowTypes'
import { cachedGitAuthorIdentity, commitModeFromRemoteStatus, formatCommitFailureToast } from './useCommitFlowGit'
import { checkpointVaultPaths, runMultipleRepositoryCheckpoint, runSingleRepositoryCheckpoint } from './useCommitFlowCheckpoint'
import { runCommitMessageDraftAction, runManualCommitPush, type ManualCommitPushConfig } from './useCommitFlowRunners'

export type { CommitMode } from './useCommitFlowTypes'


    function useAutomaticCheckpointAction(
      options: CommitFlowConfig & {
        checkpointInFlightRef: MutableRefObject<boolean>
        t: Translator
      },
    ) {
      const { aiFeaturesEnabled, autoGitAiCommitMessagesEnabled, commitMessageTarget, commitMessageTargetReady, checkpointInFlightRef, savePending, loadModifiedFiles, loadModifiedFilesForVaultPath, resolveRemoteStatusForVaultPath, setToastMessage, onPushRejected, automaticVaultPaths, vaultPath, t } = options
  return useCallback(
    async ({ savePendingBeforeCommit, retryPush, blockedPushes }: AutomaticCheckpointOptions = {}): Promise<CheckpointOutcome> => {
    if (checkpointInFlightRef.current) return false
    checkpointInFlightRef.current = true

    try {
      if (savePendingBeforeCommit) {
        await savePending()
      }

      const targetVaultPaths = checkpointVaultPaths({ automaticVaultPaths, vaultPath, retryPush })
      if (targetVaultPaths.length === 0) return true
      const runConfig = {
        retryPush,
        blockedPushes,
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

function useManualCommitPushAction(options: ManualCommitPushConfig) {
  const { checkpointInFlightRef, savePending, loadModifiedFiles, resolveRemoteStatusForVaultPath, setToastMessage, onPushRejected, manualVaultPath, vaultPath, setShowCommitDialog, t } = options
  return useCallback(
    (message: string) => runManualCommitPush({
      checkpointInFlightRef,
      savePending,
      loadModifiedFiles,
      resolveRemoteStatusForVaultPath,
      setToastMessage,
      onPushRejected,
      manualVaultPath,
      vaultPath,
      setShowCommitDialog,
      t,
    }, message),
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
