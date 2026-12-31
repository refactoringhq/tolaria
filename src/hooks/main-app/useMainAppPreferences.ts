import { useCallback, useEffect } from "react";
import { SETTINGS_SECTION_IDS } from "../../components/settingsSectionIds";
import { resolveAiTargetReadiness } from "../../lib/aiTargets";
import { isTauri } from "../../mock-tauri";
import { useAppPreferences } from "../useAppPreferences";
import { useFileActions } from "../useFileActions";
import { useMcpSetupDialogController } from "../useMcpSetupDialogController";
import { useVaultOpenedTelemetry } from "../useVaultOpenedTelemetry";
import { useVaultRenameDetection } from "../useVaultRenameDetection";
import type { MainAppSelectionState } from "./useMainAppRuntime";

export type MainAppPreferences = ReturnType<typeof useMainAppPreferences>;
export type MainAppGitRefresh = ReturnType<typeof useMainAppGitRefresh>;

export function useMainAppPreferences(ctx: MainAppSelectionState) {
	const { aiAgentsStatus, setToastMessage, resolvedPath } = ctx;
	const preferences = useAppPreferences({
		aiAgentsStatus,
		onToast: setToastMessage,
		saveSettings: ctx.saveSettings,
		settings: ctx.settings,
		settingsLoaded: ctx.settingsLoaded,
	});
	const { aiAgentPreferences, appLocale } = preferences;
	const fileActions = useFileActions({
		localVaults: ctx.platformCapabilities.localVaults,
		vaultPaths: ctx.watchedVaultPaths,
		locale: appLocale,
		selection: ctx.effectiveSelection,
		setToastMessage,
		vaultPath: resolvedPath,
	});
	const quickPromptTarget =
		ctx.lastAiWorkspaceTarget ?? aiAgentPreferences.defaultAiTarget;
	const quickPromptTargetReady = resolveAiTargetReadiness(
		quickPromptTarget,
		aiAgentsStatus,
		{
			tauri: isTauri(),
		},
	).canQueuePrompt;

	useVaultOpenedTelemetry({
		entryCount: ctx.vault.entries.length,
		gitRepoState: ctx.gitRepoState,
		resolvedPath,
	});
	const mcpSetupDialog = useMcpSetupDialogController(
		resolvedPath,
		setToastMessage,
		appLocale,
	);
	return {
		...ctx,
		...preferences,
		fileActions,
		quickPromptTarget,
		quickPromptTargetReady,
		mcpSetupDialog,
	};
}

function useMainAppGitStatusRefresh(ctx: MainAppPreferences) {
	const {
		gitSurfaces,
		resolvedPath,
		automaticGitEnabled,
		isChangesSelection,
		gitRepoState,
	} = ctx;
	const loadDefaultVaultModifiedFiles = ctx.vault.loadModifiedFiles;
	const loadAllGitModifiedFiles = gitSurfaces.loadAllModifiedFiles;
	const refreshAllGitRemoteStatuses = gitSurfaces.refreshAllRemoteStatuses;
	const refreshRemoteStatusForRepository =
		gitSurfaces.refreshRemoteStatusForRepository;
	const refreshGitRemoteStatus = useCallback(
		() => refreshRemoteStatusForRepository(resolvedPath),
		[refreshRemoteStatusForRepository, resolvedPath],
	);
	const refreshGitModifiedFiles = useCallback(async () => {
		if (!automaticGitEnabled) return;
		await Promise.all([
			loadDefaultVaultModifiedFiles(),
			loadAllGitModifiedFiles({ includeStats: isChangesSelection }),
		]);
	}, [
		automaticGitEnabled,
		isChangesSelection,
		loadAllGitModifiedFiles,
		loadDefaultVaultModifiedFiles,
	]);

	useEffect(() => {
		if (!automaticGitEnabled) return;
		if (gitRepoState !== "ready") return;
		void refreshGitModifiedFiles();
		void refreshGitRemoteStatus();
		void refreshAllGitRemoteStatuses();
	}, [
		automaticGitEnabled,
		gitRepoState,
		refreshGitModifiedFiles,
		refreshAllGitRemoteStatuses,
		refreshGitRemoteStatus,
	]);
	return {
		loadModifiedFilesForRepository: gitSurfaces.loadModifiedFilesForRepository,
		refreshRemoteStatusForRepository,
		refreshGitModifiedFiles,
	};
}

export function useMainAppGitRefresh(ctx: MainAppPreferences) {
	const { dialogs, setSettingsInitialSectionId } = ctx;
	const gitStatusRefresh = useMainAppGitStatusRefresh(ctx);

	const handleOpenSettings = useCallback(() => {
		setSettingsInitialSectionId(null);
		dialogs.openSettings();
	}, [dialogs, setSettingsInitialSectionId]);

	const handleOpenVaultSettings = useCallback(() => {
		setSettingsInitialSectionId(SETTINGS_SECTION_IDS.workspaces);
		dialogs.openSettings();
	}, [dialogs, setSettingsInitialSectionId]);

	const { detectedRenames, handleUpdateWikilinks, handleDismissRenames } =
		useVaultRenameDetection({
			reloadVault: ctx.vault.reloadVault,
			setToastMessage: ctx.setToastMessage,
			vaultPath: ctx.resolvedPath,
		});
	return {
		...ctx,
		...gitStatusRefresh,
		handleOpenSettings,
		handleOpenVaultSettings,
		detectedRenames,
		handleUpdateWikilinks,
		handleDismissRenames,
	};
}
