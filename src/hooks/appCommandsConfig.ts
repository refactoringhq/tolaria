import type { MutableRefObject, RefObject } from "react";
import type { NoteListMultiSelectionCommands } from "../components/note-list/multiSelectionCommands";
import type { AiAgentId, AiAgentsStatus } from "../lib/aiAgents";
import type { AppLocale, UiLanguagePreference } from "../lib/i18n";
import type { ThemeMode } from "../lib/themeMode";
import type { VaultAiGuidanceStatus } from "../lib/vaultAiGuidance";
import type { NoteWidthMode, SidebarSelection, VaultEntry } from "../types";
import type { GitRepositoryOption } from "../utils/gitRepositories";
import type { NoteListFilter } from "../utils/noteListHelpers";
import type { RichEditorBlockTypeDefinition } from "../utils/richEditorBlockTypes";
import type { useCommandRegistry } from "./useCommandRegistry";
import type { ImmediateCreateOptions } from "./useNoteCreation";
import type { ViewMode } from "./useViewMode";

/** Everything the app hands to its commands: keyboard, menu and command palette alike. */
export interface AppCommandsConfig {
	activeTabPath: string | null;
	activeTabPathRef: MutableRefObject<string | null>;
	entries: VaultEntry[];
	visibleNotesRef: RefObject<VaultEntry[]>;
	multiSelectionCommandRef: MutableRefObject<NoteListMultiSelectionCommands | null>;
	modifiedCount: number;
	selection: SidebarSelection;
	onQuickOpen: () => void;
	onCommandPalette: () => void;
	onSearch: () => void;
	onFindInNote?: () => void;
	onUndo?: () => void;
	onRedo?: () => void;
	canUndo?: boolean;
	canRedo?: boolean;
	undoLabel?: string | null;
	redoLabel?: string | null;
	onReplaceInNote?: () => void;
	onPastePlainText: () => void;
	onCreateNote: (type?: string, options?: ImmediateCreateOptions) => void;
	onCreateNoteOfType: (type: string) => void;
	onSave: () => void;
	onOpenSettings: () => void;
	onOpenFeedback?: () => void;
	onOpenDocs?: () => void;
	onOpenDiscord?: () => void;
	onOpenWorkspacePicker?: () => void;
	onSyncNow?: () => void;
	onDeleteNote: (path: string) => void;
	onArchiveNote: (path: string) => void;
	onUnarchiveNote: (path: string) => void;
	onCommitPush: () => void;
	onGenerateCommitMessage?: () => void;
	onPull?: () => void;
	onPullRepository?: (path: string) => void;
	onResolveConflicts?: () => void;
	onSetViewMode: (mode: ViewMode) => void;
	onToggleInspector: () => void;
	onToggleDiff?: () => void;
	onToggleRawEditor?: () => void;
	selectedViewName?: string;
	onMoveSelectedViewUp?: () => void;
	onMoveSelectedViewDown?: () => void;
	canMoveSelectedViewUp?: boolean;
	canMoveSelectedViewDown?: boolean;
	noteWidth?: NoteWidthMode;
	defaultNoteWidth?: NoteWidthMode;
	onSetNoteWidth?: (mode: NoteWidthMode) => void;
	onSetDefaultNoteWidth?: (mode: NoteWidthMode) => void;
	activeNoteModified: boolean;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onZoomReset: () => void;
	zoomLevel: number;
	onSelect: (sel: SidebarSelection) => void;
	onRenameFolder?: () => void;
	onDeleteFolder?: () => void;
	showInbox?: boolean;
	onReplaceActiveTab: (entry: VaultEntry) => void;
	onSelectNote: (entry: VaultEntry) => void;
	onGoBack?: () => void;
	onGoForward?: () => void;
	canGoBack?: boolean;
	canGoForward?: boolean;
	onOpenVault?: () => void;
	onCreateEmptyVault?: () => void;
	onAddRemote?: () => void;
	canAddRemote?: boolean;
	gitFeaturesEnabled?: boolean;
	isGitVault?: boolean;
	gitRepositories?: GitRepositoryOption[];
	onInitializeGit?: () => void;
	onCreateType?: () => void;
	aiFeaturesEnabled?: boolean;
	onToggleAIChat?: () => void;
	onToggleTableOfContents?: () => void;
	onCheckForUpdates?: () => void;
	onRemoveActiveVault?: () => void;
	onRestoreGettingStarted?: () => void;
	isGettingStartedHidden?: boolean;
	vaultCount?: number;
	locale?: AppLocale;
	systemLocale?: AppLocale;
	selectedUiLanguage?: UiLanguagePreference;
	onSetUiLanguage?: (language: UiLanguagePreference) => void;
	onSetThemeMode?: (mode: ThemeMode) => void;
	mcpStatus?: string;
	onInstallMcp?: () => void;
	aiAgentsStatus?: AiAgentsStatus;
	vaultAiGuidanceStatus?: VaultAiGuidanceStatus;
	onOpenAiAgents?: () => void;
	onRestoreVaultAiGuidance?: () => void;
	onSetDefaultAiAgent?: (agent: AiAgentId) => void;
	selectedAiAgent?: AiAgentId;
	onCycleDefaultAiAgent?: () => void;
	selectedAiAgentLabel?: string;
	claudeCodeStatus?: string;
	claudeCodeVersion?: string;
	onReloadVault?: () => void;
	onRepairVault?: () => void;
	onSetNoteIcon?: () => void;
	onRemoveNoteIcon?: () => void;
	onChangeNoteType?: () => void;
	onMoveNoteToFolder?: () => void;
	canMoveNoteToFolder?: boolean;
	onTurnCurrentBlockInto?: (target: RichEditorBlockTypeDefinition) => void;
	activeNoteHasIcon?: boolean;
	noteListFilter?: NoteListFilter;
	onSetNoteListFilter?: (filter: NoteListFilter) => void;
	onOpenInNewWindow?: () => void;
	onRevealActiveFile?: (path: string) => void;
	onCopyActiveFilePath?: (path: string) => void;
	onCopyActiveDeepLink?: (path: string) => void;
	onOpenActiveFileExternal?: (path: string) => void;
	onExportNoteAsPdf?: () => void;
	onRevealSelectedFolder?: () => void;
	onCopySelectedFolderPath?: () => void;
	onToggleFavorite?: (path: string) => void;
	onToggleOrganized?: (path: string) => void;
	onCustomizeNoteListColumns?: () => void;
	canCustomizeNoteListColumns?: boolean;
	noteListColumnsLabel?: string;
	onRestoreDeletedNote?: () => void;
	canRestoreDeletedNote?: boolean;
}

export type CommandRegistryConfig = Parameters<typeof useCommandRegistry>[0];
export type CommandRegistrySelectionState = Pick<
	CommandRegistryConfig,
	| "activeNoteModified"
	| "onZoomIn"
	| "onZoomOut"
	| "onZoomReset"
	| "zoomLevel"
	| "onSelect"
	| "onRenameFolder"
	| "onDeleteFolder"
	| "onRevealSelectedFolder"
	| "onCopySelectedFolderPath"
	| "showInbox"
	| "onGoBack"
	| "onGoForward"
	| "canGoBack"
	| "canGoForward"
	| "selection"
>;
export type CommandRegistryCoreActions = Pick<
	CommandRegistryConfig,
	| "activeTabPath"
	| "entries"
	| "modifiedCount"
	| "onQuickOpen"
	| "onCreateNote"
	| "onCreateNoteOfType"
	| "onSave"
	| "onUndo"
	| "onRedo"
	| "canUndo"
	| "canRedo"
	| "undoLabel"
	| "redoLabel"
	| "onFindInNote"
	| "onReplaceInNote"
	| "onPastePlainText"
	| "onTurnCurrentBlockInto"
	| "onOpenSettings"
	| "onOpenFeedback"
	| "onOpenDocs"
	| "onDeleteNote"
	| "onArchiveNote"
	| "onUnarchiveNote"
	| "onCommitPush"
	| "onGenerateCommitMessage"
	| "onPull"
	| "onPullRepository"
	| "onResolveConflicts"
	| "onSetViewMode"
	| "onToggleInspector"
	| "onToggleDiff"
	| "onToggleRawEditor"
	| "selectedViewName"
	| "onMoveSelectedViewUp"
	| "onMoveSelectedViewDown"
	| "canMoveSelectedViewUp"
	| "canMoveSelectedViewDown"
	| "noteWidth"
	| "defaultNoteWidth"
	| "onSetNoteWidth"
	| "onSetDefaultNoteWidth"
	| "onToggleAIChat"
	| "onToggleTableOfContents"
>;
export type CommandRegistryVaultActions = Pick<
	CommandRegistryConfig,
	| "onOpenVault"
	| "onCreateEmptyVault"
	| "onAddRemote"
	| "canAddRemote"
	| "gitFeaturesEnabled"
	| "isGitVault"
	| "gitRepositories"
	| "onInitializeGit"
	| "onCheckForUpdates"
	| "onCreateType"
	| "locale"
	| "systemLocale"
	| "selectedUiLanguage"
	| "onSetUiLanguage"
	| "onSetThemeMode"
	| "onRemoveActiveVault"
	| "onRestoreGettingStarted"
	| "isGettingStartedHidden"
	| "vaultCount"
	| "onReloadVault"
	| "onRepairVault"
	| "onOpenInNewWindow"
	| "onRevealActiveFile"
	| "onCopyActiveFilePath"
	| "onCopyActiveDeepLink"
	| "onOpenActiveFileExternal"
	| "onRestoreDeletedNote"
	| "canRestoreDeletedNote"
>;
export type CommandRegistryAiActions = Pick<
	CommandRegistryConfig,
	| "aiFeaturesEnabled"
	| "mcpStatus"
	| "onInstallMcp"
	| "aiAgentsStatus"
	| "vaultAiGuidanceStatus"
	| "onOpenAiAgents"
	| "onRestoreVaultAiGuidance"
	| "onSetDefaultAiAgent"
	| "selectedAiAgent"
	| "onCycleDefaultAiAgent"
	| "selectedAiAgentLabel"
>;
export type CommandRegistryNoteActions = Pick<
	CommandRegistryConfig,
	| "onSetNoteIcon"
	| "onRemoveNoteIcon"
	| "onChangeNoteType"
	| "onMoveNoteToFolder"
	| "canMoveNoteToFolder"
	| "onTurnCurrentBlockInto"
	| "activeNoteHasIcon"
	| "noteListFilter"
	| "onSetNoteListFilter"
	| "onToggleFavorite"
	| "onToggleOrganized"
	| "onCustomizeNoteListColumns"
	| "canCustomizeNoteListColumns"
	| "noteListColumnsLabel"
	| "onExportNoteAsPdf"
>;
