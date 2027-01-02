import { useCallback, useEffect, useMemo, useRef } from "react";
import type { GitRemoteStatus } from "../../types";
import { triggerCommitEntryAction } from "../../utils/commitEntryAction";
import { generateCommitMessage } from "../../utils/commitMessage";
import { useAppCheckpointing } from "../useAppCheckpointing";
import { useCommitFlow } from "../useCommitFlow";
import type { MainAppGitFiles } from "./useMainAppGitFiles";

export type MainAppCommitFlow = ReturnType<typeof useMainAppCommitFlow>;
type MainAppCheckpointing = ReturnType<typeof useMainAppCheckpointing>;

function commitFlowOptions(
	ctx: MainAppGitFiles,
): Parameters<typeof useCommitFlow>[0] {
	const { settings, gitSurfaces } = ctx;
	return {
		aiFeaturesEnabled: ctx.aiFeaturesEnabled,
		autoGitAiCommitMessagesEnabled:
			settings.autogit_use_ai_commit_messages === true,
		commitMessageTarget: ctx.quickPromptTarget,
		commitMessageTargetReady: ctx.quickPromptTargetReady,
		savePending: ctx.appSave.savePending,
		loadModifiedFiles: ctx.refreshGitModifiedFiles,
		loadModifiedFilesForVaultPath: ctx.loadModifiedFilesForRepository,
		resolveRemoteStatusForVaultPath: ctx.refreshRemoteStatusForRepository,
		setToastMessage: ctx.setToastMessage,
		onPushRejected: ctx.autoSync.handlePushRejected,
		automaticVaultPaths: ctx.automaticVaultPaths,
		locale: ctx.appLocale,
		manualVaultPath: gitSurfaces.commitRepositoryPath,
		vaultPath: ctx.resolvedPath,
	};
}

function useBlockedPushes(ctx: MainAppGitFiles) {
	const blocked = useRef(new Map<string, GitRemoteStatus>());
	const { activeGitRepositoryPaths, automaticGitEnabled, gitSurfaces, settings } = ctx;
	const enabled = automaticGitEnabled && settings.autogit_enabled;
	const { remoteStatusForRepository } = gitSurfaces;
	useEffect(() => {
		for (const path of blocked.current.keys()) {
			if (!enabled || !activeGitRepositoryPaths.includes(path) || remoteStatusForRepository(path)?.ahead === 0) {
				blocked.current.delete(path);
			}
		}
	}, [activeGitRepositoryPaths, enabled, remoteStatusForRepository]);
	return blocked;
}

function useMainAppCheckpointing(ctx: MainAppGitFiles) {
	const commitFlow = useCommitFlow(commitFlowOptions(ctx));
	const blockedPushes = useBlockedPushes(ctx);
	const { gitRepoState, refreshGitModifiedFiles } = ctx;
	const refreshAutoGitPendingChanges = useCallback(async () => {
		if (gitRepoState !== "ready") return;
		await refreshGitModifiedFiles();
	}, [gitRepoState, refreshGitModifiedFiles]);
	const { commitModifiedFiles } = ctx;
	const suggestedCommitMessage = useMemo(
		() => generateCommitMessage(commitModifiedFiles),
		[commitModifiedFiles],
	);
	const { recordActivity: recordAutoGitActivity } = useAppCheckpointing(
		{
			activeRemoteStatus: ctx.autoSync.remoteStatus,
			activeVaultPath: ctx.resolvedPath,
			modifiedFiles: ctx.allGitModifiedFiles,
			repositoryPaths: ctx.activeGitRepositoryPaths,
			remoteStatusForRepository: ctx.gitSurfaces.remoteStatusForRepository,
		},
		{
			automaticGitEnabled: ctx.automaticGitEnabled,
			settings: ctx.settings,
			isGitVault: ctx.isGitVault,
			hasUnsavedChanges: ctx.vault.unsavedPaths.size > 0,
			refreshPendingChanges: refreshAutoGitPendingChanges,
			onCheckpoint: (_, retryPush) =>
				commitFlow.runAutomaticCheckpoint({ retryPush, blockedPushes: blockedPushes.current }),
		},
	);
	return {
		...ctx,
		commitFlow,
		suggestedCommitMessage,
		recordAutoGitActivity,
	};
}

function useMainAppCheckpointEffects(ctx: MainAppCheckpointing) {
	const {
		changesRepositoryPath,
		gitFeaturesEnabled,
		isChangesSelection,
		loadModifiedFilesForRepository,
	} = ctx;
	useEffect(() => {
		if (!gitFeaturesEnabled) return;
		if (!isChangesSelection) return;
		void loadModifiedFilesForRepository(changesRepositoryPath, {
			includeStats: true,
		});
	}, [
		changesRepositoryPath,
		gitFeaturesEnabled,
		isChangesSelection,
		loadModifiedFilesForRepository,
	]);
}

export function useMainAppCommitFlow(ctx: MainAppGitFiles) {
	const checkpointing = useMainAppCheckpointing(ctx);
	useMainAppCheckpointEffects(checkpointing);
	const { gitFeaturesEnabled, settings, commitFlow, autoSync } = checkpointing;
	const { openCommitDialog, runAutomaticCheckpoint } = commitFlow;
	const { triggerSync, pullAndPush } = autoSync;

	const handleCommitPush = useCallback(() => {
		if (!gitFeaturesEnabled) return;
		triggerCommitEntryAction({
			autoGitEnabled: settings.autogit_enabled === true,
			openCommitDialog,
			runAutomaticCheckpoint,
		});
	}, [
		gitFeaturesEnabled,
		openCommitDialog,
		runAutomaticCheckpoint,
		settings.autogit_enabled,
	]);
	const handlePullRepository = useCallback(
		(targetVaultPath: string) => {
			if (!gitFeaturesEnabled) return;
			triggerSync(targetVaultPath);
		},
		[gitFeaturesEnabled, triggerSync],
	);
	const handlePullSelectedRepository = useCallback(() => {
		if (!gitFeaturesEnabled) return;
		triggerSync();
	}, [gitFeaturesEnabled, triggerSync]);
	const handlePullAndPushSelectedRepository = useCallback(() => {
		pullAndPush();
	}, [pullAndPush]);
	return {
		...checkpointing,
		handleCommitPush,
		handlePullRepository,
		handlePullSelectedRepository,
		handlePullAndPushSelectedRepository,
	};
}
