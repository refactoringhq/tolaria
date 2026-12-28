import { Cube } from "@phosphor-icons/react";
import { useState } from "react";
import {
	FEATURE_FLAGS,
	readFeatureFlag,
	resetFeatureFlag,
	setFeatureFlagOverride,
} from "../hooks/useFeatureFlag";
import { trackEvent } from "../lib/telemetry";
import { AiAgentSettingsSection } from "./AiAgentSettingsSection";
import { ExportFolderSettings } from "./ExportFolderSettings";
import { GitSettingsSection } from "./GitSettingsSection";
import { PrivacySettingsSection } from "./PrivacySettingsSection";
import {
	AppearanceSettingsSection,
	LanguageSettingsSection,
	SyncAndUpdatesSection,
} from "./SettingsAppearanceSections";
import {
	SectionHeading,
	SettingsGroup,
	SettingsRow,
	SettingsSection,
	SettingsSwitchControl,
	SettingsSwitchRow,
} from "./SettingsControls";
import { EditorTypographySettings } from "./SettingsEditorTypography";
import type { SettingsBodyProps, Translate } from "./settingsPanelModel";
import { SETTINGS_SECTION_IDS } from "./settingsSectionIds";
import { Button } from "./ui/button";
import { VaultContentSettingsSection } from "./VaultContentSettingsSection";
import { WorkspaceSettingsSection } from "./WorkspaceSettingsSection";

export function SettingsFeatureFlagsSection({
	t,
	onFeatureFlagsChanged,
}: {
	t: SettingsBodyProps["t"];
	onFeatureFlagsChanged?: () => void;
}) {
	const [, refresh] = useState(0);
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.featureFlags}>
			<SectionHeading title={t("settings.featureFlags.title")} />
			<SettingsGroup>
				{FEATURE_FLAGS.map((flag) => (
					<SettingsRow
						key={flag.name}
						label={flag.name}
						description={t(flag.descriptionKey)}
						controlWidth="auto"
					>
						<div className="flex items-center justify-between gap-3 lg:justify-end">
							<span
								className="min-w-10 text-xs text-muted-foreground"
								aria-live="polite"
							>
								{readFeatureFlag(flag.name)
									? t("settings.featureFlags.on")
									: t("settings.featureFlags.off")}
							</span>
							<SettingsSwitchControl
								label={t("settings.featureFlags.toggle", { name: flag.name })}
								checked={readFeatureFlag(flag.name)}
								onChange={(enabled) => {
									setFeatureFlagOverride(flag.name, enabled);
									onFeatureFlagsChanged?.();
									trackEvent("feature_flag_override_changed", {
										flag: flag.name,
										enabled: Number(enabled),
									});
									refresh((value) => value + 1);
								}}
							/>
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => {
									resetFeatureFlag(flag.name);
									onFeatureFlagsChanged?.();
									trackEvent("feature_flag_override_reset", {
										flag: flag.name,
									});
									refresh((value) => value + 1);
								}}
								aria-label={t("settings.featureFlags.reset", {
									name: flag.name,
								})}
							>
								{t("settings.featureFlags.resetLabel")}
							</Button>
						</div>
					</SettingsRow>
				))}
			</SettingsGroup>
		</SettingsSection>
	);
}

export function SettingsSyncAndAppearanceSections(options: SettingsBodyProps) {
	return (
		<>
			<SettingsSection id={SETTINGS_SECTION_IDS.sync} showDivider={false}>
				<SyncAndUpdatesSection {...options} />
			</SettingsSection>
			<WorkspaceSettingsGroup options={options} />
			{options.platformCapabilities?.git !== false && (
				<SettingsSection id={SETTINGS_SECTION_IDS.autogit}>
					<GitSettingsSection {...options} />
				</SettingsSection>
			)}
			<AppearanceSettingsGroup options={options} />
		</>
	);
}

function WorkspaceSettingsGroup({ options }: { options: SettingsBodyProps }) {
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.workspaces}>
			<SectionHeading
				icon={<Cube size={16} aria-hidden="true" />}
				title={options.t("settings.workspaces.title")}
			/>
			<WorkspaceSettingsSection
				defaultWorkspacePath={options.defaultWorkspacePath}
				enabled={options.multiWorkspaceEnabled}
				locale={options.locale}
				onEnabledChange={options.setMultiWorkspaceEnabled}
				onRemoveVault={options.onRemoveVault}
				onReorderVaults={options.onReorderVaults}
				onSetDefaultWorkspace={options.onSetDefaultWorkspace}
				onUpdateWorkspaceIdentity={options.onUpdateWorkspaceIdentity}
				vaults={options.vaults}
			/>
		</SettingsSection>
	);
}

function AppearanceSettingsGroup({ options }: { options: SettingsBodyProps }) {
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.appearance}>
			<SectionHeading title={options.t("settings.appearance.title")} />
			<SettingsGroup>
				<AppearanceSettingsSection
					t={options.t}
					themeMode={options.themeMode}
					setThemeMode={options.setThemeMode}
					dateDisplayFormat={options.dateDisplayFormat}
					setDateDisplayFormat={options.setDateDisplayFormat}
					firstDayOfWeek={options.firstDayOfWeek}
					setFirstDayOfWeek={options.setFirstDayOfWeek}
					alwaysShowScrollbars={options.alwaysShowScrollbars}
					setAlwaysShowScrollbars={options.setAlwaysShowScrollbars}
				/>
				<EditorTypographySettings {...options} />
				<LanguageSettingsSection
					t={options.t}
					locale={options.locale}
					systemLocale={options.systemLocale}
					uiLanguage={options.uiLanguage}
					setUiLanguage={options.setUiLanguage}
				/>
			</SettingsGroup>
		</SettingsSection>
	);
}

export function SettingsContentSections(options: SettingsBodyProps) {
	const {
		t,
		defaultNoteWidth,
		setDefaultNoteWidth,
		sidebarTypePluralizationEnabled,
		setSidebarTypePluralizationEnabled,
		initialH1AutoRename,
		setInitialH1AutoRename,
		hideGitignoredFiles,
		setHideGitignoredFiles,
		allNotesFileVisibility,
		setAllNotesFileVisibility,
	} = options;
	return (
		<>
			<SettingsSection id={SETTINGS_SECTION_IDS.content}>
				<VaultContentSettingsSection
					t={t}
					defaultNoteWidth={defaultNoteWidth}
					setDefaultNoteWidth={setDefaultNoteWidth}
					sidebarTypePluralizationEnabled={sidebarTypePluralizationEnabled}
					setSidebarTypePluralizationEnabled={
						setSidebarTypePluralizationEnabled
					}
					initialH1AutoRename={initialH1AutoRename}
					setInitialH1AutoRename={setInitialH1AutoRename}
					hideGitignoredFiles={hideGitignoredFiles}
					setHideGitignoredFiles={setHideGitignoredFiles}
					allNotesFileVisibility={allNotesFileVisibility}
					setAllNotesFileVisibility={setAllNotesFileVisibility}
				/>
			</SettingsSection>
			<ExportSettingsGroup options={options} />
		</>
	);
}

/** Desktop only: the web app has no exporter that writes files. */
function ExportSettingsGroup({ options }: { options: SettingsBodyProps }) {
	if (options.platformCapabilities?.localVaults === false) return null;
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.export}>
			<ExportFolderSettings
				t={options.t}
				exportFolder={options.exportFolder}
				setExportFolder={options.setExportFolder}
			/>
		</SettingsSection>
	);
}

export function SettingsAgentWorkflowSections(options: SettingsBodyProps) {
	return (
		<>
			<AiSettingsGroup options={options} />
			<WorkflowSettingsGroup options={options} />
			<PrivacySettingsGroup options={options} />
		</>
	);
}

function AiSettingsGroup({ options }: { options: SettingsBodyProps }) {
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.ai}>
			<AiAgentSettingsSection
				t={options.t}
				aiFeaturesEnabled={options.aiFeaturesEnabled}
				setAiFeaturesEnabled={options.setAiFeaturesEnabled}
				aiAgentsStatus={options.aiAgentsStatus}
				defaultAiAgent={options.defaultAiAgent}
				setDefaultAiAgent={options.setDefaultAiAgent}
				defaultAiTarget={options.defaultAiTarget}
				setDefaultAiTarget={options.setDefaultAiTarget}
				aiModelProviders={options.aiModelProviders}
				setAiModelProviders={options.setAiModelProviders}
				onCopyMcpConfig={options.onCopyMcpConfig}
				mcpAllowedRoots={options.mcpAllowedRoots}
				setMcpAllowedRoots={options.setMcpAllowedRoots}
			/>
		</SettingsSection>
	);
}

function WorkflowSettingsGroup({ options }: { options: SettingsBodyProps }) {
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.workflow}>
			<OrganizationWorkflowSection
				t={options.t}
				checked={options.explicitOrganization}
				onChange={options.setExplicitOrganization}
				autoAdvanceInboxAfterOrganize={options.autoAdvanceInboxAfterOrganize}
				onChangeAutoAdvanceInboxAfterOrganize={
					options.setAutoAdvanceInboxAfterOrganize
				}
			/>
		</SettingsSection>
	);
}

function PrivacySettingsGroup({ options }: { options: SettingsBodyProps }) {
	return (
		<SettingsSection id={SETTINGS_SECTION_IDS.privacy}>
			<PrivacySettingsSection
				t={options.t}
				crashReporting={options.crashReporting}
				setCrashReporting={options.setCrashReporting}
				analytics={options.analytics}
				setAnalytics={options.setAnalytics}
			/>
		</SettingsSection>
	);
}

export function OrganizationWorkflowSection({
	t,
	checked,
	onChange,
	autoAdvanceInboxAfterOrganize,
	onChangeAutoAdvanceInboxAfterOrganize,
}: {
	t: Translate;
	checked: boolean;
	onChange: (value: boolean) => void;
	autoAdvanceInboxAfterOrganize: boolean;
	onChangeAutoAdvanceInboxAfterOrganize: (value: boolean) => void;
}) {
	return (
		<>
			<SectionHeading title={t("settings.workflow.title")} />

			<SettingsGroup>
				<SettingsSwitchRow
					label={t("settings.workflow.explicit")}
					description={t("settings.workflow.explicitDescription")}
					checked={checked}
					onChange={onChange}
					testId="settings-explicit-organization"
				/>

				<SettingsSwitchRow
					label={t("settings.workflow.autoAdvance")}
					description={t("settings.workflow.autoAdvanceDescription")}
					checked={autoAdvanceInboxAfterOrganize}
					onChange={onChangeAutoAdvanceInboxAfterOrganize}
					testId="settings-auto-advance-inbox-after-organize"
				/>
			</SettingsGroup>
		</>
	);
}
