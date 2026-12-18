import { useCallback, useEffect, useMemo } from "react";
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

function useMainAppCheckpointing(ctx: MainAppGitFiles) {
	const commitFlow = useCommitFlow(commitFlowOptions(ctx));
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
	const {
		activitySignature: autoGitActivitySignature,
		recordActivity: recordAutoGitActivity,
	} = useAppCheckpointing(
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
			onCheckpoint: () => commitFlow.runAutomaticCheckpoint(),
		},
	);
	return {
		...ctx,
		commitFlow,
		suggestedCommitMessage,
		autoGitActivitySignature,
		recordAutoGitActivity,
	};
}

function useMainAppCheckpointEffects(ctx: MainAppCheckpointing) {
	const {
		changesRepositoryPath,
		gitFeaturesEnabled,
		isChangesSelection,
		loadModifiedFilesForRepository,
		autoGitActivitySignature,
		recordAutoGitActivity,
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

	useEffect(() => {
		if (autoGitActivitySignature.length === 0) return;
		recordAutoGitActivity();
	}, [autoGitActivitySignature, recordAutoGitActivity]);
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
