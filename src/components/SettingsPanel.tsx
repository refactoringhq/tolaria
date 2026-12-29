import { X } from "@phosphor-icons/react";
import { getVersion } from "@tauri-apps/api/app";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type AiAgentsStatus,
	createMissingAiAgentsStatus,
} from "../lib/aiAgents";
import {
	type AppLocale,
	createTranslator,
	resolveEffectiveLocale,
} from "../lib/i18n";
import type { PlatformCapabilities } from "../lib/platformCapabilities";
import { trackAllNotesVisibilityChanged } from "../lib/productAnalytics";
import { isAlphaBuild } from "../lib/telemetry";
import type { ThemeMode } from "../lib/themeMode";
import type { Settings } from "../types";
import {
	type AllNotesFileVisibility,
	settingsWithAllNotesFileVisibility,
} from "../utils/allNotesFileVisibility";
import { registerMacosDismissableEscapeSurface } from "../utils/macosDismissableEscapeSurface";
import { SettingsBodyNav } from "./SettingsBodyNav";
import {
	SectionHeading,
	SettingsGroup,
	SettingsRow,
	SettingsSection,
} from "./SettingsControls";
import { SettingsFooter } from "./SettingsFooter";
import {
	SettingsAgentWorkflowSections,
	SettingsContentSections,
	SettingsFeatureFlagsSection,
	SettingsSyncAndAppearanceSections,
} from "./SettingsPanelSections";
import {
	applyThemeModeSelection,
	buildSettingsFromDraft,
	createSettingsDraft,
	createSettingsDraftSetters,
	isSaveShortcut,
	type SettingsBodyProps,
	type SettingsDraft,
	type SettingsDraftSetters,
	type SettingsDraftUpdater,
	type Translate,
} from "./settingsPanelModel";
import {
	trackSettingsPreferenceChanges,
	trackTelemetryConsentChange,
} from "./settingsPreferenceTracking";
import type { VaultOption } from "./status-bar/types";
import { Button } from "./ui/button";
import {
	useSettingsPanelAutofocus,
	useSettingsPanelFocusTrap,
} from "./useSettingsPanelFocus";

interface SettingsPanelProps {
	open: boolean;
	settings: Settings;
	aiAgentsStatus?: AiAgentsStatus;
	initialSectionId?: string | null;
	locale?: AppLocale;
	systemLocale?: AppLocale;
	onSave: (settings: Settings) => void;
	onFeatureFlagsChanged?: () => void;
	onCopyMcpConfig?: () => void;
	vaults?: VaultOption[];
	defaultWorkspacePath?: string | null;
	onRemoveVault?: (path: string) => void;
	onReorderVaults?: (orderedPaths: string[]) => void;
	onSetDefaultWorkspace?: (path: string) => void;
	onUpdateWorkspaceIdentity?: (
		path: string,
		patch: Partial<VaultOption>,
	) => void;
	isGitVault?: boolean;
	vaultPath?: string;
	explicitOrganizationEnabled?: boolean;
	onSaveExplicitOrganization?: (enabled: boolean) => void;
	platformCapabilities?: PlatformCapabilities;
	onClose: () => void;
}

type SettingsPanelResolvedProps = Pick<
	SettingsPanelInnerProps,
	| "aiAgentsStatus"
	| "defaultWorkspacePath"
	| "explicitOrganizationEnabled"
	| "initialSectionId"
	| "isGitVault"
	| "locale"
	| "systemLocale"
	| "vaultPath"
	| "vaults"
>;

function resolveSettingsPanelLocaleProps(options: SettingsPanelProps) {
	const locale = options.locale ?? "en";
	return {
		aiAgentsStatus: options.aiAgentsStatus ?? createMissingAiAgentsStatus(),
		initialSectionId: options.initialSectionId ?? null,
		locale,
		systemLocale: options.systemLocale ?? locale,
	};
}

function resolveSettingsPanelVaultProps(options: SettingsPanelProps) {
	return {
		defaultWorkspacePath: options.defaultWorkspacePath ?? null,
		explicitOrganizationEnabled: options.explicitOrganizationEnabled ?? true,
		isGitVault: options.isGitVault ?? true,
		vaultPath: options.vaultPath ?? "",
		vaults: options.vaults ?? [],
	};
}

function resolveSettingsPanelProps(
	options: SettingsPanelProps,
): SettingsPanelResolvedProps {
	return {
		...resolveSettingsPanelLocaleProps(options),
		...resolveSettingsPanelVaultProps(options),
	};
}

export function SettingsPanel(options: SettingsPanelProps) {
	const { open, ...panelProps } = options;
	const resolved = resolveSettingsPanelProps(options);
	const { explicitOrganizationEnabled } = resolved;
	const initialDraft = useMemo(
		() => createSettingsDraft(options.settings, explicitOrganizationEnabled),
		[explicitOrganizationEnabled, options.settings],
	);
	if (!open) return null;

	return (
		<SettingsPanelInner
			{...panelProps}
			{...resolved}
			initialDraft={initialDraft}
		/>
	);
}

type SettingsPanelInnerProps = Omit<
	SettingsPanelProps,
	| "open"
	| "explicitOrganizationEnabled"
	| "aiAgentsStatus"
	| "isGitVault"
	| "vaultPath"
	| "platformCapabilities"
> & {
	aiAgentsStatus: AiAgentsStatus;
	initialDraft: SettingsDraft;
	initialSectionId: string | null;
	locale: AppLocale;
	systemLocale: AppLocale;
	isGitVault: boolean;
	vaultPath: string;
	explicitOrganizationEnabled: boolean;
	platformCapabilities?: PlatformCapabilities;
};

function useSettingsDraftActions(
	options: Pick<
		SettingsPanelInnerProps,
		| "initialDraft"
		| "onClose"
		| "onSave"
		| "onSaveExplicitOrganization"
		| "settings"
	>,
) {
	const {
		initialDraft,
		onClose,
		onSave,
		onSaveExplicitOrganization,
		settings,
	} = options;
	const [draft, setDraft] = useState(initialDraft);
	const [draftSource, setDraftSource] = useState(initialDraft);
	if (draftSource !== initialDraft) {
		setDraftSource(initialDraft);
		setDraft(initialDraft);
	}
	const updateDraft = useCallback(
		<Key extends keyof SettingsDraft>(key: Key, value: SettingsDraft[Key]) => {
			setDraft((current) => ({ ...current, [key]: value }));
		},
		[],
	);
	const handleGitignoredVisibilityChange = useCallback(
		(value: boolean) => {
			updateDraft("hideGitignoredFiles", value);
			onSave({ ...settings, hide_gitignored_files: value });
		},
		[onSave, settings, updateDraft],
	);
	const handleAllNotesFileVisibilityChange = useCallback(
		(value: AllNotesFileVisibility) => {
			trackAllNotesVisibilityChanged(draft.allNotesFileVisibility, value);
			updateDraft("allNotesFileVisibility", value);
			onSave(settingsWithAllNotesFileVisibility(settings, value));
		},
		[draft.allNotesFileVisibility, onSave, settings, updateDraft],
	);
	const handleThemeModeChange = useCallback(
		(value: ThemeMode) => {
			updateDraft("themeMode", value);
			applyThemeModeSelection(value);
			onSave({ ...settings, theme_mode: value });
		},
		[onSave, settings, updateDraft],
	);
	const handleSave = useCallback(() => {
		trackTelemetryConsentChange(
			settings.analytics_enabled === true,
			draft.analytics,
		);
		trackSettingsPreferenceChanges(settings, draft);
		onSave(buildSettingsFromDraft(settings, draft));
		onSaveExplicitOrganization?.(draft.explicitOrganization);
		onClose();
	}, [draft, onClose, onSave, onSaveExplicitOrganization, settings]);
	return {
		draft,
		updateDraft,
		handleGitignoredVisibilityChange,
		handleAllNotesFileVisibilityChange,
		handleThemeModeChange,
		handleSave,
	};
}

function useSettingsPanelInteractions(options: {
	backdropRef: React.RefObject<HTMLDivElement | null>;
	handleSave: () => void;
	initialSectionId?: string | null;
	onClose: () => void;
	panelRef: React.RefObject<HTMLDivElement | null>;
}): void {
	const { backdropRef, handleSave, initialSectionId, onClose, panelRef } =
		options;
	useEffect(registerMacosDismissableEscapeSurface, []);
	useSettingsPanelAutofocus(panelRef);
	useSettingsPanelFocusTrap(panelRef);
	useEffect(() => {
		if (!initialSectionId) return;
		const timer = window.setTimeout(
			() =>
				document
					.getElementById(initialSectionId)
					?.scrollIntoView({ block: "start" }),
			50,
		);
		return () => window.clearTimeout(timer);
	}, [initialSectionId]);
	useEffect(() => {
		const handleKeyDown = (event: globalThis.KeyboardEvent) => {
			if (event.key === "Escape") {
				event.stopPropagation();
				onClose();
			} else if (isSaveShortcut(event)) {
				event.preventDefault();
				handleSave();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [handleSave, onClose]);
	useEffect(() => {
		const backdrop = backdropRef.current;
		if (!backdrop) return;
		const handleBackdropClick = (event: MouseEvent) => {
			if (event.target === backdrop) onClose();
		};
		backdrop.addEventListener("click", handleBackdropClick);
		return () => backdrop.removeEventListener("click", handleBackdropClick);
	}, [backdropRef, onClose]);
}

function SettingsPanelInner(options: SettingsPanelInnerProps) {
	const backdropRef = useRef<HTMLDivElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const [appVersion, setAppVersion] = useState<string | null>(null);
	useEffect(() => {
		let active = true;
		void getVersion()
			.then((version) => {
				if (active) setAppVersion(version);
			})
			.catch(() => {
				if (active) setAppVersion(null);
			});
		return () => {
			active = false;
		};
	}, []);
	const draftActions = useSettingsDraftActions({
		initialDraft: options.initialDraft,
		onClose: options.onClose,
		onSave: options.onSave,
		onSaveExplicitOrganization: options.onSaveExplicitOrganization,
		settings: options.settings,
	});
	const { draft, handleSave } = draftActions;
	const draftLocale = resolveEffectiveLocale(draft.uiLanguage, [
		options.systemLocale,
	]);
	const t = createTranslator(draftLocale);
	useSettingsPanelInteractions({
		backdropRef,
		panelRef,
		handleSave,
		initialSectionId: options.initialSectionId,
		onClose: options.onClose,
	});
	const bodyProps = createSettingsPanelBodyProps(
		options,
		draftActions,
		draftLocale,
		t,
	);

	return (
		<SettingsPanelFrame
			{...{ backdropRef, handleSave, onClose: options.onClose, panelRef, t }}
		>
			<SettingsBodyFromDraft {...bodyProps} appVersion={appVersion} />
		</SettingsPanelFrame>
	);
}

function createSettingsPanelBodyProps(
	options: SettingsPanelInnerProps,
	actions: Pick<
		ReturnType<typeof useSettingsDraftActions>,
		| "draft"
		| "updateDraft"
		| "handleGitignoredVisibilityChange"
		| "handleAllNotesFileVisibilityChange"
		| "handleThemeModeChange"
	>,
	draftLocale: AppLocale,
	t: Translate,
): Omit<SettingsBodyFromDraftProps, "appVersion"> {
	return {
		t,
		onFeatureFlagsChanged: options.onFeatureFlagsChanged,
		draft: actions.draft,
		locale: draftLocale,
		systemLocale: options.systemLocale,
		updateDraft: actions.updateDraft,
		isGitVault: options.isGitVault,
		vaultPath: options.vaultPath,
		aiAgentsStatus: options.aiAgentsStatus,
		onCopyMcpConfig: options.onCopyMcpConfig,
		vaults: options.vaults ?? [],
		defaultWorkspacePath: options.defaultWorkspacePath,
		onRemoveVault: options.onRemoveVault,
		onReorderVaults: options.onReorderVaults,
		onSetDefaultWorkspace: options.onSetDefaultWorkspace,
		onUpdateWorkspaceIdentity: options.onUpdateWorkspaceIdentity,
		setThemeMode: actions.handleThemeModeChange,
		setHideGitignoredFiles: actions.handleGitignoredVisibilityChange,
		setAllNotesFileVisibility: actions.handleAllNotesFileVisibilityChange,
		platformCapabilities: options.platformCapabilities,
	};
}

interface SettingsPanelFrameProps {
	backdropRef: React.RefObject<HTMLDivElement | null>;
	children: ReactNode;
	handleSave: () => void;
	onClose: () => void;
	panelRef: React.RefObject<HTMLDivElement | null>;
	t: Translate;
}

function SettingsPanelFrame({
	backdropRef,
	children,
	handleSave,
	onClose,
	panelRef,
	t,
}: SettingsPanelFrameProps) {
	return (
		<div
			ref={backdropRef}
			className="fixed inset-0 z-[1300] flex items-center justify-center"
			style={{ background: "var(--shadow-overlay)" }}
			data-testid="settings-panel"
		>
			<SettingsBackdropCloseButton onClose={onClose} t={t} />
			<div
				ref={panelRef}
				className="relative rounded-lg border border-border bg-background shadow-[0_18px_55px_var(--shadow-dialog)]"
				style={{
					width: "min(960px, calc(100vw - 48px))",
					maxHeight: "86vh",
					display: "flex",
					flexDirection: "column",
				}}
			>
				<SettingsHeader onClose={onClose} t={t} />
				{children}
				<SettingsFooter onClose={onClose} onSave={handleSave} t={t} />
			</div>
		</div>
	);
}

function SettingsBackdropCloseButton({
	onClose,
	t,
}: {
	onClose: () => void;
	t: Translate;
}) {
	return (
		<button
			type="button"
			aria-label={t("settings.close")}
			className="absolute inset-0 cursor-default border-0 bg-transparent p-0"
			onClick={onClose}
		/>
	);
}

function SettingsHeader({ onClose, t }: { onClose: () => void; t: Translate }) {
	return (
		<div
			className="flex items-center justify-between shrink-0"
			style={{
				height: 56,
				padding: "0 24px",
				borderBottom: "1px solid var(--border)",
			}}
		>
			<span
				style={{ fontSize: 16, fontWeight: 600, color: "var(--foreground)" }}
			>
				{t("settings.title")}
			</span>
			<Button
				variant="ghost"
				size="icon-sm"
				onClick={onClose}
				title={t("settings.close")}
				aria-label={t("settings.close")}
			>
				<X size={16} />
			</Button>
		</div>
	);
}

type SettingsBodyFromDraftProps = Omit<
	SettingsBodyProps,
	keyof SettingsDraft | keyof SettingsDraftSetters
> &
	Pick<
		SettingsBodyProps,
		"setThemeMode" | "setHideGitignoredFiles" | "setAllNotesFileVisibility"
	> & {
		appVersion: string | null;
		draft: SettingsDraft;
		updateDraft: SettingsDraftUpdater;
		onFeatureFlagsChanged?: () => void;
	};

function SettingsBodyFromDraft({
	draft,
	updateDraft,
	setThemeMode,
	setHideGitignoredFiles,
	setAllNotesFileVisibility,
	onFeatureFlagsChanged,
	...bodyProps
}: SettingsBodyFromDraftProps) {
	return (
		<SettingsBody
			{...bodyProps}
			onFeatureFlagsChanged={onFeatureFlagsChanged}
			{...draft}
			{...createSettingsDraftSetters(draft, updateDraft)}
			setThemeMode={setThemeMode}
			setHideGitignoredFiles={setHideGitignoredFiles}
			setAllNotesFileVisibility={setAllNotesFileVisibility}
		/>
	);
}

function SettingsBody(
	props: SettingsBodyProps & {
		appVersion: string | null;
		onFeatureFlagsChanged?: () => void;
	},
) {
	const showFeatureFlags = typeof isAlphaBuild === "function" && isAlphaBuild();
	return (
		<div className="flex min-h-0 flex-1 overflow-hidden">
			<SettingsBodyNav
				t={props.t}
				showGit={props.platformCapabilities?.git !== false}
				showExport={props.platformCapabilities?.localVaults !== false}
				showFeatureFlags={showFeatureFlags}
			/>
			<div
				className="min-w-0 flex-1 overflow-auto px-6 py-4"
				data-testid="settings-scroll-area"
			>
				<SettingsSyncAndAppearanceSections {...props} />
				<SettingsContentSections {...props} />
				<SettingsAgentWorkflowSections {...props} />
				{showFeatureFlags && (
					<SettingsFeatureFlagsSection
						t={props.t}
						onFeatureFlagsChanged={props.onFeatureFlagsChanged}
					/>
				)}
				<SettingsSection>
					<SectionHeading title={props.t("settings.version.title")} />
					<SettingsGroup>
						<SettingsRow
							label={props.t("settings.version.label")}
							testId="settings-app-version"
						>
							<span className="text-sm text-muted-foreground">
								{props.appVersion ?? "—"}
							</span>
						</SettingsRow>
					</SettingsGroup>
				</SettingsSection>
			</div>
		</div>
	);
}
