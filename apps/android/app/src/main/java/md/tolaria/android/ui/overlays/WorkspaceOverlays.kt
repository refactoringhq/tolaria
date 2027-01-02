package md.tolaria.android.ui.overlays

import android.os.StatFs
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.CommandGroup
import md.tolaria.android.core.library.CommandPaletteContext
import md.tolaria.android.core.library.CommandPaletteEngine
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.markdown.MarkdownSourceBlocks
import md.tolaria.android.core.markdown.MarkdownTables
import md.tolaria.android.core.markdown.TableAlignment
import md.tolaria.android.core.markdown.TldrawWhiteboards
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ConflictChoice
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.model.FilterCondition
import md.tolaria.android.model.FilterGroup
import md.tolaria.android.model.FilterOp
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PrimaryListTarget
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.SavedViewDefinition
import md.tolaria.android.model.ThemeMode
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.VaultRemovalImpact
import md.tolaria.android.model.VaultSyncState
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.PrototypeChromeBar
import md.tolaria.android.ui.components.PrototypeModalHost
import md.tolaria.android.ui.components.PrototypeSegmentRow
import md.tolaria.android.ui.components.PrototypeToggleSwitch
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.components.TolariaSegmentedSelector
import md.tolaria.android.ui.components.VaultAvatarBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.components.tolariaFilterChipColors
import md.tolaria.android.ui.theme.InterFontFamily
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaIcons
import md.tolaria.android.ui.theme.TolariaPalette
import md.tolaria.android.ui.theme.VaultStartupMarkArt

@Composable
fun WorkspaceOverlayHost(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onPickSafFolder: () -> Unit,
    onOpenBrowserUrl: (String) -> Unit,
    onPickMarkdownFiles: () -> Unit = {},
    onShareNote: (Note) -> Unit = {},
    onExportPdf: (Note) -> Unit = {},
    onExportVaultZip: () -> Unit = {},
) {
    when (val overlay = state.overlay) {
        ActiveOverlay.None -> Unit
        ActiveOverlay.CommandPalette -> CommandPaletteModal(state, viewModel)

        // Onboarding & Tour
        ActiveOverlay.Welcome -> WelcomeScreen(viewModel)
        is ActiveOverlay.Tour -> TourScreen(overlay.step, viewModel)
        ActiveOverlay.SetupVault -> SetupVaultScreen(viewModel, onPickSafFolder)

        // Vaults, GitHub, Sync & Storage Recovery
        ActiveOverlay.VaultSwitcher -> VaultSwitcherSheet(state, viewModel)
        ActiveOverlay.VaultManager -> VaultManagerScreen(state, viewModel)
        ActiveOverlay.AddVault -> AddVaultSheet(viewModel, onPickSafFolder)
        ActiveOverlay.GitHubSignIn -> GitHubSignInScreen(state, viewModel, onOpenBrowserUrl)
        ActiveOverlay.GitHubAccessConfig -> GitHubAccessConfigSheet(viewModel, onOpenBrowserUrl)
        ActiveOverlay.GitHubRepos -> GitHubReposScreen(state, viewModel, onOpenBrowserUrl)
        is ActiveOverlay.CloneByUrl -> CloneByUrlSheet(overlay.initialUrl, overlay.initialName, state, viewModel)
        ActiveOverlay.SyncStatus -> SyncStatusSheet(state, viewModel)
        ActiveOverlay.CommitAndSync -> CommitAndSyncSheet(state, viewModel)
        is ActiveOverlay.ConflictReview -> ConflictReviewScreen(overlay.review, viewModel)
        is ActiveOverlay.RemoveVaultConfirm -> RemoveVaultConfirmDialog(overlay.impact, viewModel)
        is ActiveOverlay.RenameVault -> RenameVaultDialog(overlay.vaultId, state, viewModel)
        ActiveOverlay.SyncAndStorageHelp -> SyncAndStorageHelpSheet(viewModel)
        ActiveOverlay.OfflineChanges -> OfflineChangesSheet(state, viewModel)
        ActiveOverlay.ExportVault -> ExportVaultSheet(state, viewModel, onExportVaultZip)
        is ActiveOverlay.FolderRecovery -> FolderRecoverySheet(overlay.missing, viewModel, onPickSafFolder)
        ActiveOverlay.StorageFull -> StorageFullSheet(viewModel)
        ActiveOverlay.VaultReadError -> VaultReadErrorSheet(viewModel)
        ActiveOverlay.VaultOpening -> VaultOpeningSheet(state, viewModel)

        // Settings, Account, Privacy & Help
        ActiveOverlay.Settings -> SettingsFullScreen(state, viewModel)
        ActiveOverlay.WritingAndListSettings -> WritingAndListSettingsSheet(state, viewModel)
        ActiveOverlay.PrivacySettings -> PrivacySettingsSheet(state, viewModel)
        ActiveOverlay.DataAndUpdatesSettings -> DataAndUpdatesSettingsSheet(state, viewModel)
        ActiveOverlay.KeyboardShortcuts -> KeyboardShortcutsSheet(viewModel)
        ActiveOverlay.HelpAndFeedback -> HelpAndFeedbackSheet(viewModel)
        ActiveOverlay.FeedbackDraft -> FeedbackDraftSheet(state, viewModel)
        ActiveOverlay.AboutTolaria -> AboutTolariaSheet(viewModel)
        ActiveOverlay.Account -> AccountScreen(state, viewModel)
        is ActiveOverlay.AccountAuth -> AccountAuthScreen(overlay.isSignUp, viewModel)
        is ActiveOverlay.AccountVerify -> AccountVerifyScreen(overlay, viewModel)
        is ActiveOverlay.AccountExpired -> AccountExpiredScreen(overlay, viewModel)
        ActiveOverlay.AccountRecovery -> AccountRecoveryScreen(viewModel)
        ActiveOverlay.AccountRecoveryKey -> AccountRecoveryKeyScreen(state, viewModel)
        is ActiveOverlay.AccountReady -> AccountReadyScreen(state, viewModel)
        ActiveOverlay.AccountProfile -> AccountProfileScreen(state, viewModel)
        ActiveOverlay.AccountDevices -> AccountDevicesScreen(state, viewModel)
        is ActiveOverlay.AccountSignOutDevice -> AccountSignOutDeviceSheet(overlay.deviceId, state, viewModel)
        ActiveOverlay.AccountSignOut -> AccountSignOutSheet(viewModel)
        ActiveOverlay.AccountDelete -> AccountDeleteSheet(viewModel)

        // Organize, Views, Types, Trash & Checklists
        ActiveOverlay.Checklists -> ChecklistsSheet(state, viewModel)
        ActiveOverlay.CustomizeList -> CustomizeListSheet(state, viewModel)
        is ActiveOverlay.ViewEditor -> SavedViewEditorScreen(overlay, state, viewModel)
        ActiveOverlay.ManageTypes -> ManageTypesSheet(state, viewModel)
        is ActiveOverlay.TypeEditor -> TypeDefinitionEditorSheet(overlay.editingTypeName, state, viewModel)
        is ActiveOverlay.RemoveTypeConfirm -> RemoveTypeConfirmSheet(overlay.typeName, state, viewModel)
        is ActiveOverlay.BulkEditFields -> BulkEditFieldsSheet(overlay.selectedField, state, viewModel)
        is ActiveOverlay.TrashInspect -> TrashInspectSheet(overlay.trashedId, state, viewModel)
        is ActiveOverlay.TrashPurgeConfirm -> TrashPurgeConfirmSheet(overlay.trashedId, state, viewModel)

        // Files & Attachments
        ActiveOverlay.FilesBrowser -> FilesBrowserSheet(state, viewModel, onPickMarkdownFiles)
        is ActiveOverlay.FolderContents -> FolderContentsSheet(overlay.folderPath, state, viewModel)
        is ActiveOverlay.FilePreview -> FilePreviewSheet(overlay.relativePath, state, viewModel)
        is ActiveOverlay.FileDetails -> FileDetailsSheet(overlay.noteId, state, viewModel)
        ActiveOverlay.ImportMarkdown -> ImportMarkdownSheet(viewModel, onPickMarkdownFiles)
        ActiveOverlay.ImportPaused -> ImportPausedSheet(viewModel)
        ActiveOverlay.ImportReview -> ImportReviewSheet(state, viewModel)
        is ActiveOverlay.FolderCreate -> FolderCreateDialog(overlay.parentPath, overlay.moveCurrentNoteAfter, state, viewModel)
        is ActiveOverlay.FolderRename -> FolderRenameDialog(overlay.folderPath, viewModel)

        // Note Tools, Editor Sheets, Templates, Capture, History & Sharing
        is ActiveOverlay.NoteActions -> NoteActionsSheet(overlay.noteId, state, viewModel, onShareNote, onExportPdf)
        ActiveOverlay.CreateFromTemplate -> CreateFromTemplateSheet(viewModel)
        is ActiveOverlay.UseTemplate -> UseTemplateSheet(overlay.templateId, state, viewModel)
        is ActiveOverlay.IncomingCapture -> IncomingCaptureSheet(overlay, state, viewModel)
        is ActiveOverlay.InsertBlock -> InsertBlockSheet(overlay.prefix, viewModel)
        is ActiveOverlay.LinkNotePicker -> LinkNotePickerSheet(overlay.forRelationKey, state, viewModel)
        ActiveOverlay.Outline -> NoteOutlineSheet(state, viewModel)
        ActiveOverlay.AddSectionHeading -> AddSectionHeadingSheet(viewModel)
        ActiveOverlay.FindReplace -> FindReplaceSheet(state, viewModel)
        is ActiveOverlay.CustomProperties -> CustomPropertiesSheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.EditCustomProperty -> EditCustomPropertySheet(overlay.noteId, overlay.propKey, state, viewModel)
        is ActiveOverlay.Neighborhood -> NeighborhoodSheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.AddLinkTarget -> AddLinkTargetSheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.CreateLinkedNote -> CreateLinkedNoteSheet(overlay.noteId, overlay.initialTitle, viewModel)
        is ActiveOverlay.VersionHistory -> VersionHistorySheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.CompareVersion -> CompareVersionSheet(overlay.noteId, overlay.revisionIndex, state, viewModel)
        is ActiveOverlay.ShareCopy -> ShareCopySheet(overlay.noteId, state, viewModel, onShareNote, onExportPdf)
        is ActiveOverlay.PublishLink -> PublishLinkSheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.ReaderPreview -> ReaderPreviewSheet(overlay.noteId, state, viewModel)
        is ActiveOverlay.RevokeLinkConfirm -> RevokeLinkConfirmSheet(overlay.noteId, viewModel)

        // Shared With Me
        ActiveOverlay.SharedWithMe -> SharedWithMeSheet(state, viewModel)
        ActiveOverlay.SharedInvitation -> SharedInvitationSheet(viewModel)
        ActiveOverlay.SharedGuestNote -> SharedGuestNoteSheet(viewModel)
        ActiveOverlay.SharedAccessRemoved -> SharedAccessRemovedSheet(viewModel)
        ActiveOverlay.SharedAskAccess -> SharedAskAccessSheet(viewModel)
        ActiveOverlay.SharedLeaveConfirm -> SharedLeaveConfirmSheet(viewModel)

        // Direct Note & Block Modals
        is ActiveOverlay.RenameNote -> RenameNoteDialog(overlay.noteId, state, viewModel)
        is ActiveOverlay.MoveNote -> MoveNoteDialog(overlay.noteId, state, viewModel)
        is ActiveOverlay.SourceBlockEditor -> SourceBlockEditorModal(overlay.blockKey, state, viewModel)
        is ActiveOverlay.TableEditor -> TableEditorModal(overlay.tableKey, state, viewModel)
        is ActiveOverlay.WhiteboardEditor -> WhiteboardEditorModal(overlay.boardKey, state, viewModel)
    }
}

/**
 * Pixel-perfect Settings screen matching `settings.png`!
 */
@Composable
private fun SettingsFullScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val activeVault = state.catalog.activeSummary()
    val syncSummary = when {
        activeVault?.isGit != true -> "On device"
        state.isSyncing -> "Syncing…"
        state.syncRecord.status == VaultSyncState.DIVERGED -> "Conflict"
        state.syncRecord.status == VaultSyncState.FAILED -> "Sync issue"
        state.syncRecord.pendingPaths.isNotEmpty() -> "${state.syncRecord.pendingPaths.size} pending"
        else -> "Up to date"
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Settings", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            // Account Card (top standalone card in `settings.png`)
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Account",
                    value = if (state.account.authenticated) state.account.name else "Sign in",
                    icon = PhosphorIcons.UserCircle,
                    iconTint = MaterialTheme.colorScheme.primary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.Account) },
                )
            }

            // Vaults section
            SectionHeadingLabel(text = "Vaults")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Active vault",
                    value = activeVault?.label ?: "None",
                    icon = PhosphorIcons.Stack,
                    iconTint = ext.textSecondary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.VaultSwitcher) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "Sync",
                    value = syncSummary,
                    icon = PhosphorIcons.CloudCheck,
                    iconTint = ext.textSecondary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.SyncStatus) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 54.dp)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "AutoGit",
                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                        color = ext.textHeading,
                        modifier = Modifier.weight(1f),
                    )
                    PrototypeToggleSwitch(
                        checked = state.settings.autoGit,
                        onCheckedChange = { viewModel.setAutoGit(it) },
                    )
                }
            }
            Text(
                text = "Automatically commit and sync changes in ${activeVault?.label ?: "this vault"}.",
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp),
                color = ext.textSecondary,
                modifier = Modifier.padding(start = 12.dp, top = 8.dp, bottom = 4.dp),
            )

            // Appearance section (exact `Theme` segmented row + `Color` 4-tile swatch row + `Show thumbnails` toggle)
            SectionHeadingLabel(text = "Appearance")
            GroupedCardContainer {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "Theme",
                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                        color = ext.textHeading,
                        modifier = Modifier.weight(1f),
                    )
                    PrototypeSegmentRow(
                        options = listOf(
                            ThemeMode.SYSTEM to "System",
                            ThemeMode.LIGHT to "Light",
                            ThemeMode.DARK to "Dark",
                        ),
                        selected = state.settings.theme,
                        onSelect = { viewModel.setThemeMode(it) },
                    )
                }

                GroupedCardDivider(startIndent = 16.dp)

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = "Color",
                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                        color = ext.textHeading,
                    )
                    PaletteSwatchRow(
                        selected = state.settings.palette,
                        isDark = ext.dark,
                        onSelect = { viewModel.setPalette(it) },
                    )
                }

                GroupedCardDivider(startIndent = 16.dp)

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .defaultMinSize(minHeight = 54.dp)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Show thumbnails",
                        style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                        color = ext.textHeading,
                        modifier = Modifier.weight(1f),
                    )
                    PrototypeToggleSwitch(
                        checked = state.settings.showThumbnails,
                        onCheckedChange = { viewModel.setShowThumbnails(it) },
                    )
                }
            }

            // Preferences section
            SectionHeadingLabel(text = "Preferences")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Writing & note list",
                    icon = PhosphorIcons.TextAa,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.WritingAndListSettings) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "Privacy",
                    icon = PhosphorIcons.ShieldCheck,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.PrivacySettings) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "Data & updates",
                    icon = PhosphorIcons.SlidersHorizontal,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.DataAndUpdatesSettings) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "Keyboard shortcuts",
                    icon = PhosphorIcons.Keyboard,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.KeyboardShortcuts) },
                )
            }

            // Support section
            SectionHeadingLabel(text = "Support")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Help & feedback",
                    icon = PhosphorIcons.Question,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.HelpAndFeedback) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "Welcome & tour",
                    icon = PhosphorIcons.Compass,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.Welcome) },
                )
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(
                    title = "About Tolaria",
                    icon = PhosphorIcons.Info,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AboutTolaria) },
                )
            }
        }
    }
}

@Composable
private fun WritingAndListSettingsSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val previewFont = if (state.settings.editorFont == EditorFontChoice.SERIF) FontFamily.Serif else InterFontFamily

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Writing & note list", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Live writing preview card matching `.writing-sample`
            GroupedCardContainer {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "The craft of editing",
                        fontFamily = InterTightFontFamily,
                        fontWeight = FontWeight.Bold,
                        fontSize = (state.settings.editorTextSizeSp * 1.32f).sp,
                        color = ext.textHeading,
                    )
                    Text(
                        text = "Good editing starts with knowing what to leave alone. Keep one clear thought per paragraph and let plain Markdown stay effortless to read.",
                        fontFamily = previewFont,
                        fontSize = state.settings.editorTextSizeSp.sp,
                        lineHeight = (state.settings.editorTextSizeSp * 1.54f).sp,
                        color = ext.textSecondary,
                    )
                }
            }

            SectionHeadingLabel(text = "Writing")
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Typeface", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeSegmentRow(
                        options = listOf(EditorFontChoice.SYSTEM to "System", EditorFontChoice.SERIF to "Serif"),
                        selected = state.settings.editorFont,
                        onSelect = { viewModel.setEditorFont(it) },
                    )
                }
                GroupedCardDivider(startIndent = 16.dp)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Text size", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    IconButton(
                        onClick = { viewModel.setEditorTextSize(state.settings.editorTextSizeSp - 1) },
                        enabled = state.settings.editorTextSizeSp > 14,
                    ) { Icon(PhosphorIcons.Minus, contentDescription = "Decrease text size", modifier = Modifier.size(18.dp)) }
                    Text("${state.settings.editorTextSizeSp} sp", style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                    IconButton(
                        onClick = { viewModel.setEditorTextSize(state.settings.editorTextSizeSp + 1) },
                        enabled = state.settings.editorTextSizeSp < 23,
                    ) { Icon(PhosphorIcons.Plus, contentDescription = "Increase text size", modifier = Modifier.size(18.dp)) }
                }
            }

            SectionHeadingLabel(text = "Note list")
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Preview lines", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeSegmentRow(
                        options = listOf(1 to "1", 2 to "2", 3 to "3"),
                        selected = state.settings.previewLines,
                        onSelect = { viewModel.setPreviewLines(it) },
                    )
                }
                GroupedCardDivider(startIndent = 16.dp)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Show thumbnails", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeToggleSwitch(checked = state.settings.showThumbnails, onCheckedChange = { viewModel.setShowThumbnails(it) })
                }
            }
        }
    }
}

@Composable
private fun PrivacySettingsSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Privacy", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.weight(1f).fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Tolaria is local-first. Your note content, titles, filenames, and vault paths are never sent to analytics or crash reporting.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Anonymous usage analytics", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading)
                        Text("Helps us understand which features are useful", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                    }
                    PrototypeToggleSwitch(checked = state.settings.analytics, onCheckedChange = { viewModel.setAnalyticsConsent(it) })
                }
                GroupedCardDivider(startIndent = 16.dp)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Crash diagnostics", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading)
                        Text("Sends anonymized crash traces on opt-in", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                    }
                    PrototypeToggleSwitch(checked = state.settings.crashReporting, onCheckedChange = { viewModel.setCrashReportingConsent(it) })
                }
            }
        }
    }
}

@Composable
private fun DataAndUpdatesSettingsSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val context = LocalContext.current

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Data & updates", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SectionHeadingLabel(text = "Release channel")
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Channel", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeSegmentRow(
                        options = listOf(ReleaseChannel.STABLE to "Stable", ReleaseChannel.ALPHA to "Alpha"),
                        selected = state.settings.updateChannel,
                        onSelect = { viewModel.setReleaseChannel(it) },
                    )
                }
            }

            SectionHeadingLabel(text = "Vault data & recovery")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Manage vaults",
                    icon = PhosphorIcons.Stack,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.VaultManager) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Export vault (.zip)",
                    icon = PhosphorIcons.Export,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.ExportVault) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Storage & cache",
                    icon = PhosphorIcons.HardDrive,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.StorageFull) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Sync & storage guide",
                    icon = PhosphorIcons.CloudCheck,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.SyncAndStorageHelp) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Clear cached previews",
                    icon = PhosphorIcons.Trash,
                    onClick = { viewModel.clearCachedPreviews(context) },
                )
            }
        }
    }
}

@Composable
private fun KeyboardShortcutsSheet(viewModel: TolariaViewModel) {
    val shortcuts = listOf(
        "Command palette" to "Ctrl / ⌘ + K",
        "New note" to "Ctrl / ⌘ + N",
        "Save now" to "Ctrl / ⌘ + S",
        "Find & replace" to "Ctrl / ⌘ + F",
        "Toggle properties" to "Ctrl / ⌘ + \\",
        "Toggle raw Markdown" to "Ctrl / ⌘ + Shift + M",
        "Undo / Redo" to "Ctrl / ⌘ + Z / Shift + Z",
        "Back / Forward note" to "Alt + ← / →",
    )
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Keyboard shortcuts", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        ) {
            GroupedCardContainer {
                shortcuts.forEachIndexed { idx, (label, keys) ->
                    if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                    PrototypeChoiceRow(title = label, value = keys)
                }
            }
        }
    }
}

@Composable
private fun HelpAndFeedbackSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val faqs = listOf(
        "Where are my notes stored?" to "Notes are stored as plain .md files inside your selected vault folder on device. You can export or sync them anytime.",
        "How does GitHub sync work?" to "Tolaria uses standard Git commits via your own private GitHub repository. AutoGit can sync automatically when enabled.",
        "Can I work completely offline?" to "Yes. Reading, editing, searching, checklists, Kanban boards, and attachments all run locally without internet access.",
        "What happens when I delete a note?" to "Deleted notes move into Recently deleted inside the vault so you can restore or permanently purge them later.",
        "How do wikilinks work?" to "Type [[ in any note or tap the link button to connect notes. Backlinks update automatically across the vault.",
    )
    var openFaq by remember { mutableStateOf<Int?>(0) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Help & feedback", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SectionHeadingLabel(text = "Common questions")
            GroupedCardContainer {
                faqs.forEachIndexed { idx, (q, a) ->
                    if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { openFaq = if (openFaq == idx) null else idx }
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(q, style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp), color = ext.textHeading, modifier = Modifier.weight(1f))
                            Icon(PhosphorIcons.CaretDown, contentDescription = null, tint = ext.textFaint, modifier = Modifier.size(15.dp))
                        }
                        AnimatedVisibility(visible = openFaq == idx) {
                            Text(a, style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                        }
                    }
                }
            }
            Button(
                onClick = { viewModel.pushOverlay(ActiveOverlay.FeedbackDraft) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Send feedback") }
        }
    }
}

@Composable
private fun FeedbackDraftSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    var draft by remember(state.feedbackDraft) { mutableStateOf(state.feedbackDraft) }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Send feedback", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                label = { Text("What can we improve?") },
                minLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    viewModel.saveFeedbackDraft(draft)
                    viewModel.popOverlay()
                },
                enabled = draft.isNotBlank(),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Save feedback note") }
        }
    }
}

@Composable
private fun AboutTolariaSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "About Tolaria", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(PhosphorIcons.TolariaDrop, contentDescription = "Tolaria", tint = Color.Unspecified, modifier = Modifier.size(44.dp))
            Text("Tolaria for Android", fontFamily = InterTightFontFamily, fontWeight = FontWeight.Bold, fontSize = 24.sp, color = ext.textHeading)
            Text("Plain-Markdown knowledge workspace for phones & tablets.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            Spacer(Modifier.height(6.dp))
            GroupedCardContainer {
                PrototypeChoiceRow(title = "Typography", value = "Inter & Inter Tight (OFL)")
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Icons", value = "Phosphor Icons (MIT)")
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Editor", value = "TipTap / ProseMirror")
            }
        }
    }
}

@Composable
private fun SyncAndStorageHelpSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Sync & storage", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            GroupedCardContainer {
                PrototypeChoiceRow(title = "Local vaults", subtitle = "Stored privately in app storage or your chosen Android folder.")
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "GitHub sync", subtitle = "Standard Git push & pull with automatic 3-way conflict review.")
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Atomic writes", subtitle = "Crash-safe write journal ensures notes are never half-written.")
            }
        }
    }
}

@Composable
private fun OfflineChangesSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val paths = state.syncRecord.pendingPaths.keys.toList()
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Pending changes", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (paths.isEmpty()) {
                Text("Everything is synced and up to date.", style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.textSecondary)
            } else {
                GroupedCardContainer {
                    paths.forEachIndexed { idx, p ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        PrototypeChoiceRow(title = p, icon = PhosphorIcons.FileMd)
                    }
                }
                Button(
                    onClick = { viewModel.popOverlay(); viewModel.triggerManualSync() },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) { Text("Sync now") }
            }
        }
    }
}

@Composable
private fun ExportVaultSheet(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onExportVaultZip: () -> Unit,
) {
    val active = state.catalog.activeSummary()
    val count = state.snapshot?.notes?.size ?: 0
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Export vault", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Create a standard .zip archive of \"${active?.label ?: "Tolaria"}\" ($count files) including all Markdown notes, folders, and attachments.",
                style = MaterialTheme.typography.bodyMedium,
                color = LocalTolariaColors.current.textSecondary,
            )
            Button(
                onClick = {
                    viewModel.popOverlay()
                    onExportVaultZip()
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Export .zip archive") }
        }
    }
}

@Composable
private fun FolderRecoverySheet(
    missing: Boolean,
    viewModel: TolariaViewModel,
    onPickSafFolder: () -> Unit,
) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = if (missing) "Folder missing" else "Reconnect folder", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            VaultStartupMarkArt(failed = true)
            Text(
                text = if (missing) "Android could not find this folder. Re-select it to restore access to your notes."
                else "Folder permission expired. Grant access again to continue syncing.",
                style = MaterialTheme.typography.bodyMedium,
                color = LocalTolariaColors.current.textSecondary,
            )
            Button(onClick = onPickSafFolder, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth().height(48.dp)) {
                Text("Choose folder")
            }
        }
    }
}

@Composable
private fun StorageFullSheet(viewModel: TolariaViewModel) {
    val context = LocalContext.current
    val availableMb = remember {
        runCatching {
            val stat = StatFs(context.filesDir.absolutePath)
            (stat.availableBytes / (1024L * 1024L))
        }.getOrDefault(0L)
    }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Device storage", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                PrototypeChoiceRow(title = "Available device space", value = "$availableMb MB", icon = PhosphorIcons.HardDrive)
            }
            Button(
                onClick = { viewModel.clearCachedPreviews(context) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Clear cached previews") }
        }
    }
}

@Composable
private fun VaultReadErrorSheet(viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Could not open vault", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            VaultStartupMarkArt(failed = true)
            Text("Check storage permissions or switch to another vault.", style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.textSecondary)
            Button(onClick = { viewModel.popOverlay(); viewModel.reloadVaultFromDisk() }, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) { Text("Retry") }
        }
    }
}

@Composable
private fun VaultOpeningSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            VaultStartupMarkArt(failed = false)
            Text("Opening ${state.catalog.activeSummary()?.label ?: "vault"}…", style = MaterialTheme.typography.titleLarge)
            CircularProgressIndicator()
        }
    }
}

@Composable
private fun CloneByUrlSheet(
    initialUrl: String,
    initialName: String,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    var url by remember(initialUrl) { mutableStateOf(initialUrl) }
    var name by remember(initialName) { mutableStateOf(initialName) }

    PrototypeModalHost(onDismiss = { viewModel.clearCloneError(); viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Clone by Git URL", onBack = { viewModel.clearCloneError(); viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = url,
                onValueChange = { url = it; if (state.cloneError != null) viewModel.clearCloneError() },
                label = { Text("Repository URL") },
                placeholder = { Text("https://github.com/owner/repo") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Vault name (optional)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            if (state.cloneError != null) {
                Text(state.cloneError, style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.errorText)
            }
            Button(
                onClick = { viewModel.cloneGitHubRepository(url, name) },
                enabled = url.isNotBlank() && state.cloneProgress == null,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Clone vault") }
        }
    }
}

@Composable
private fun GitHubAccessConfigSheet(viewModel: TolariaViewModel, onOpenBrowserUrl: (String) -> Unit) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "GitHub repository access", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Tolaria only sees the specific repositories you authorize in GitHub App settings.",
                style = MaterialTheme.typography.bodyMedium,
                color = LocalTolariaColors.current.textSecondary,
            )
            Button(
                onClick = { onOpenBrowserUrl("https://github.com/settings/installations") },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Open GitHub settings") }
        }
    }
}

@Composable
private fun CommandPaletteModal(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var query by remember { mutableStateOf("") }
    val allCommands = remember(state.snapshot, state.selectedNote, state.activeScope, state.editor.mode, state.canGoBack, state.canGoForward, state.canUndo, state.canRedo) {
        CommandPaletteEngine.buildCommands(
            CommandPaletteContext(
                snapshot = state.snapshot,
                selectedNote = state.selectedNote,
                activeScope = state.activeScope,
                canGoBack = state.canGoBack,
                canGoForward = state.canGoForward,
                canUndo = state.canUndo,
                canRedo = state.canRedo,
                isRawMode = state.editor.mode == EditorViewMode.RAW,
                defaultNoteWidth = state.snapshot?.vaultConfig?.resolvedDefaultNoteWidth() ?: NoteWidth.NORMAL,
                hasGitRemote = state.catalog.activeSummary()?.isGit == true,
            ),
        )
    }
    val matches = remember(allCommands, query) { CommandPaletteEngine.filterAndRank(allCommands, query) }
    val noteMatches = remember(state.snapshot?.notes, query) {
        val pool = state.snapshot?.notes.orEmpty().filter { it.isMarkdown && !it.archived }
        if (query.isBlank()) pool.take(4) else NoteLibraryEngine.quickOpen(pool, query, maxResults = 5)
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.42f))
            .clickable { viewModel.popOverlay() }
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 28.dp),
        contentAlignment = Alignment.TopCenter,
    ) {
        Surface(
            modifier = Modifier
                .widthIn(max = 510.dp)
                .fillMaxWidth()
                .clickable(enabled = false) {},
            shape = RoundedCornerShape(27.dp),
            color = ext.panel,
            shadowElevation = 14.dp,
        ) {
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Command palette", style = MaterialTheme.typography.titleLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    IconButton(onClick = { viewModel.popOverlay() }, modifier = Modifier.size(40.dp)) {
                        Icon(PhosphorIcons.X, contentDescription = "Close command palette", modifier = Modifier.size(20.dp))
                    }
                }
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("Jump to a note or run a command…") },
                    leadingIcon = { Icon(PhosphorIcons.MagnifyingGlass, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    singleLine = true,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Column(
                    modifier = Modifier
                        .heightIn(max = 420.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    if (noteMatches.isNotEmpty()) {
                        SectionHeadingLabel(text = "Notes", modifier = Modifier.padding(start = 8.dp, top = 6.dp, bottom = 4.dp))
                        noteMatches.forEach { n ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable {
                                        viewModel.popOverlay()
                                        viewModel.openNote(n.id)
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(TolariaIcons.forIconOrType(n.icon, n.type), contentDescription = null, tint = ext.toneInk(n.typeTone), modifier = Modifier.size(18.dp))
                                Text(n.title, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                Text(n.type, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                            }
                        }
                    }

                    val grouped = remember(matches) {
                        CommandGroup.entries.mapNotNull { grp ->
                            val groupCmds = matches.filter { it.group == grp }
                            if (groupCmds.isEmpty()) null else grp to groupCmds
                        }
                    }
                    grouped.forEach { (group, groupCmds) ->
                        SectionHeadingLabel(text = group.label, modifier = Modifier.padding(start = 8.dp, top = 10.dp, bottom = 4.dp))
                        groupCmds.forEach { cmd ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .clickable { viewModel.executeCommand(cmd.id) }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(cmd.label, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                if (cmd.shortcutHint != null) {
                                    Surface(shape = RoundedCornerShape(8.dp), color = ext.well) {
                                        Text(cmd.shortcutHint, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary, modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun VaultSwitcherSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val vaults = state.catalog.allEntries()

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Vaults", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                vaults.forEachIndexed { idx, vault ->
                    if (idx > 0) GroupedCardDivider(startIndent = 60.dp)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 60.dp)
                            .clickable {
                                if (!vault.isActive) viewModel.switchVault(vault.id)
                                else viewModel.popOverlay()
                            }
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        VaultAvatarBadge(vaultName = vault.label, index = idx, size = 36.dp)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(vault.label, style = MaterialTheme.typography.titleMedium, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                text = if (vault.isGit) "GitHub repository" else "On this device",
                                style = MaterialTheme.typography.labelMedium,
                                color = ext.textSecondary,
                            )
                        }
                        if (vault.isActive) {
                            Icon(PhosphorIcons.Check, contentDescription = "Active vault", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(19.dp))
                        }
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.VaultManager) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.weight(1f).height(46.dp),
                ) { Text("Manage") }
                Button(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.weight(1f).height(46.dp),
                ) { Text("Add vault") }
            }
        }
    }
}

@Composable
private fun VaultManagerScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val vaults = state.catalog.allEntries()

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Manage vaults",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) }) { Text("+ Add") }
            },
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            vaults.forEachIndexed { idx, vault ->
                GroupedCardContainer {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        VaultAvatarBadge(vaultName = vault.label, index = idx, size = 38.dp)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(vault.label, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                            Text(
                                text = if (vault.isGit) vault.location else "Local device storage",
                                style = MaterialTheme.typography.labelMedium,
                                color = ext.textSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        IconButton(onClick = { viewModel.pushOverlay(ActiveOverlay.RenameVault(vault.id)) }) {
                            Icon(PhosphorIcons.PencilSimple, contentDescription = "Rename vault", tint = ext.textSecondary, modifier = Modifier.size(19.dp))
                        }
                        IconButton(onClick = { viewModel.requestRemoveVault(vault) }) {
                            Icon(PhosphorIcons.Trash, contentDescription = "Remove vault", tint = ext.errorText, modifier = Modifier.size(19.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AddVaultSheet(viewModel: TolariaViewModel, onPickSafFolder: () -> Unit) {
    var localName by remember { mutableStateOf("") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Add a vault", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = localName,
                        onValueChange = { localName = it },
                        label = { Text("Create new local vault") },
                        placeholder = { Text("e.g. Work or Journal") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = { viewModel.createNewLocalVault(localName.ifBlank { "My Vault" }) },
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.fillMaxWidth().height(46.dp),
                    ) { Text("Create local vault") }
                }
            }
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Connect with GitHub",
                    subtitle = "Clone and sync private or public repositories",
                    icon = PhosphorIcons.GithubLogo,
                    iconTint = MaterialTheme.colorScheme.primary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubSignIn) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Clone by Git URL",
                    subtitle = "Enter an HTTPS repository address",
                    icon = PhosphorIcons.GitBranch,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.CloneByUrl()) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Open folder on device",
                    subtitle = "Import an existing Android folder",
                    icon = PhosphorIcons.FolderOpen,
                    showChevron = true,
                    onClick = onPickSafFolder,
                )
            }
        }
    }
}

@Composable
private fun GitHubSignInScreen(state: WorkspaceUiState, viewModel: TolariaViewModel, onOpenBrowserUrl: (String) -> Unit) {
    val ext = LocalTolariaColors.current
    val clipboard = LocalClipboardManager.current

    PrototypeModalHost(onDismiss = { viewModel.cancelGitHubSignIn(); viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Connect GitHub", onBack = { viewModel.cancelGitHubSignIn(); viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (state.githubSession != null) {
                GroupedCardContainer {
                    Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Signed in as @${state.githubSession.login}", style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                        Text("Your GitHub token is encrypted in Android Keystore.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubRepos) }, shape = RoundedCornerShape(24.dp)) { Text("Choose repository") }
                            OutlinedButton(onClick = { viewModel.signOutGitHub() }, shape = RoundedCornerShape(24.dp)) { Text("Sign out") }
                        }
                        if (state.githubSession.provider == "github-app") {
                            OutlinedButton(
                                onClick = { onOpenBrowserUrl("https://github.com/settings/installations") },
                                shape = RoundedCornerShape(24.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) { Text("Configure repositories on GitHub") }
                        }
                    }
                }
            } else {
                Text(
                    "Sign in with GitHub Device Flow to clone private or public Markdown vaults, or clone a public HTTPS repository directly.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = ext.textSecondary,
                )
                if (state.githubDeviceCode != null) {
                    val code = state.githubDeviceCode
                    Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.primaryContainer) {
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Text("Enter this code on GitHub", style = MaterialTheme.typography.labelLarge)
                            Text(
                                text = code.userCode,
                                style = MaterialTheme.typography.headlineMedium.copy(fontFamily = FontFamily.Monospace, letterSpacing = 3.sp),
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                OutlinedButton(onClick = {
                                    clipboard.setText(AnnotatedString(code.userCode))
                                    viewModel.showSnackbar("Copied code ${code.userCode}")
                                }) { Text("Copy code") }
                                Button(onClick = { onOpenBrowserUrl(code.verificationUri) }) { Text("Open GitHub") }
                            }
                            Text("Waiting for GitHub authorization…", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                        }
                    }
                } else {
                    Button(
                        onClick = { viewModel.startGitHubDeviceSignIn() },
                        enabled = !state.githubLoading,
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                    ) {
                        if (state.githubLoading) CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                        else Text("Sign in with GitHub")
                    }
                }
                if (state.githubError != null) {
                    Text(state.githubError, style = MaterialTheme.typography.bodyMedium, color = ext.errorText)
                }
                HorizontalDivider(color = ext.line)
                OutlinedButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubRepos) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) { Text("Clone public GitHub URL without sign-in") }
            }
        }
    }
}

@Composable
private fun GitHubReposScreen(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onOpenBrowserUrl: (String) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var search by remember { mutableStateOf("") }
    var directUrl by remember { mutableStateOf("") }

    LaunchedEffect(state.githubSession?.login) {
        if (state.githubSession != null) viewModel.loadGitHubRepositories()
    }

    DisposableEffect(lifecycleOwner, state.githubSession?.login) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && state.githubSession != null && state.githubRepos.isEmpty()) {
                viewModel.loadGitHubRepositories()
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val filtered = remember(state.githubRepos, search) {
        if (search.isBlank()) state.githubRepos else state.githubRepos.filter { it.fullName.contains(search, true) }
    }

    PrototypeModalHost(onDismiss = { viewModel.clearCloneError(); viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Clone GitHub vault",
            onBack = { viewModel.clearCloneError(); viewModel.popOverlay() },
            trailing = {
                if (state.githubSession != null) {
                    IconButton(onClick = { viewModel.loadGitHubRepositories() }, enabled = !state.githubLoading) {
                        Icon(PhosphorIcons.ArrowsClockwise, contentDescription = "Refresh repositories", modifier = Modifier.size(20.dp))
                    }
                }
            },
        )

        if (state.cloneProgress != null) {
            val p = state.cloneProgress
            Surface(color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth().padding(14.dp), shape = RoundedCornerShape(16.dp)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = if (p.total > 0) "${p.phase} (${p.completed}/${p.total})" else p.phase,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    if (p.total > 0) {
                        LinearProgressIndicator(progress = { (p.completed.toFloat() / p.total.toFloat()).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
                    } else {
                        LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    }
                    TextButton(onClick = { viewModel.cancelClone() }) { Text("Cancel clone") }
                }
            }
        }

        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = directUrl,
                onValueChange = { directUrl = it; if (state.cloneError != null) viewModel.clearCloneError() },
                label = { Text("https://github.com/owner/repo or owner/repo") },
                singleLine = true,
                isError = state.cloneError != null,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    focusManager.clearFocus()
                    keyboard?.hide()
                    viewModel.cloneGitHubRepository(directUrl, "")
                },
                enabled = directUrl.isNotBlank() && state.cloneProgress == null,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(46.dp),
            ) { Text("Clone repository URL") }
            if (state.cloneError != null) {
                Surface(shape = RoundedCornerShape(12.dp), color = ext.errorBg, modifier = Modifier.fillMaxWidth()) {
                    Text(state.cloneError, style = MaterialTheme.typography.bodyMedium, color = ext.errorText, modifier = Modifier.padding(12.dp))
                }
            }
        }

        if (state.githubSession != null) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Filter your repositories…") },
                leadingIcon = { Icon(PhosphorIcons.MagnifyingGlass, contentDescription = null, modifier = Modifier.size(18.dp)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            )

            when {
                state.githubLoading && state.githubRepos.isEmpty() -> {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator()
                    }
                }
                state.githubError != null && state.githubRepos.isEmpty() -> {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(state.githubError, style = MaterialTheme.typography.bodyMedium, color = ext.errorText)
                        Button(onClick = { viewModel.loadGitHubRepositories() }) { Text("Retry") }
                    }
                }
                state.githubRepos.isEmpty() && state.githubReposLoaded -> {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("No accessible repositories yet. Grant repository access in GitHub settings, then return here.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                        Button(onClick = { onOpenBrowserUrl("https://github.com/settings/installations") }, modifier = Modifier.fillMaxWidth()) { Text("Configure repositories on GitHub") }
                        OutlinedButton(onClick = { viewModel.loadGitHubRepositories() }, modifier = Modifier.fillMaxWidth()) { Text("Refresh list") }
                    }
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(filtered, key = { it.id }) { repo ->
                            val owner = repo.fullName.substringBefore('/', "")
                            val repoName = repo.fullName.substringAfter('/', repo.fullName)
                            GroupedCardContainer {
                                PrototypeChoiceRow(
                                    title = repoName,
                                    subtitle = "$owner · ${if (repo.isPrivate) "Private" else "Public"}",
                                    icon = if (repo.isPrivate) PhosphorIcons.Lock else PhosphorIcons.Globe,
                                    iconTint = MaterialTheme.colorScheme.primary,
                                    showChevron = true,
                                    onClick = {
                                        if (state.cloneProgress == null) {
                                            focusManager.clearFocus()
                                            keyboard?.hide()
                                            viewModel.cloneGitHubRepository(repo.cloneUrl, repoName)
                                        }
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SyncStatusSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val active = state.catalog.activeSummary()
    val rec = state.syncRecord

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = active?.label ?: "Sync status", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = when {
                            active?.isGit != true -> "Local device vault — all edits are saved immediately on device."
                            state.isSyncing -> "Syncing (${rec.phase?.name?.lowercase() ?: "active"})…"
                            rec.status == VaultSyncState.DIVERGED -> "Diverged from GitHub — review conflicts before pushing."
                            rec.status == VaultSyncState.FAILED -> "Last sync failed (${rec.error?.name ?: "Network"})."
                            rec.pendingPaths.isNotEmpty() -> "${rec.pendingPaths.size} local file change(s) pending sync."
                            else -> "Up to date with GitHub."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = ext.textHeading,
                    )
                    if (rec.lastCommitId != null) {
                        Text("Last synced commit: ${rec.lastCommitId.take(7)}", style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                    }
                }
            }

            if (active?.isGit == true) {
                if (state.pendingConflictReview != null) {
                    Button(
                        onClick = { viewModel.pushOverlay(ActiveOverlay.ConflictReview(state.pendingConflictReview)) },
                        colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) { Text("Review & resolve conflicts") }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = { viewModel.pushOverlay(ActiveOverlay.CommitAndSync) }, shape = RoundedCornerShape(24.dp), modifier = Modifier.weight(1f).height(48.dp)) { Text("Commit") }
                        Button(
                            onClick = { viewModel.popOverlay(); viewModel.triggerManualSync() },
                            enabled = !state.isSyncing,
                            shape = RoundedCornerShape(24.dp),
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) { Text("Sync now") }
                    }
                    if (rec.pendingPaths.isNotEmpty()) {
                        TextButton(
                            onClick = { viewModel.pushOverlay(ActiveOverlay.OfflineChanges) },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text("View ${rec.pendingPaths.size} pending changes") }
                    }
                }
            } else {
                OutlinedButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) },
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                ) { Text("Connect a GitHub vault") }
            }
        }
    }
}

@Composable
private fun CommitAndSyncSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    var message by remember { mutableStateOf("Update notes from Android") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Commit changes", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                "${state.syncRecord.pendingPaths.size.coerceAtLeast(1)} pending change(s) ready to commit before syncing with GitHub.",
                style = MaterialTheme.typography.bodyMedium,
                color = LocalTolariaColors.current.textSecondary,
            )
            OutlinedTextField(value = message, onValueChange = { message = it }, label = { Text("Commit message") }, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { viewModel.commitLocalAndOptionalSync(message, syncAfter = false) }, enabled = message.isNotBlank(), shape = RoundedCornerShape(24.dp), modifier = Modifier.weight(1f)) { Text("Commit locally") }
                Button(onClick = { viewModel.commitLocalAndOptionalSync(message, syncAfter = true) }, enabled = message.isNotBlank(), shape = RoundedCornerShape(24.dp), modifier = Modifier.weight(1f)) { Text("Commit & Sync") }
            }
        }
    }
}

@Composable
private fun ConflictReviewScreen(review: GitConflictReview, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var choices by remember(review) { mutableStateOf(review.files.associate { it.path to ConflictChoice.BOTH }) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Resolve sync conflicts", onBack = { viewModel.popOverlay() })
        LazyColumn(modifier = Modifier.weight(1f), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items(review.files, key = { it.path }) { cf ->
                val currentChoice = choices[cf.path] ?: ConflictChoice.BOTH
                GroupedCardContainer {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(cf.path, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                        PrototypeSegmentRow(
                            options = listOf(
                                ConflictChoice.LOCAL to "Keep local",
                                ConflictChoice.REMOTE to "Keep remote",
                                ConflictChoice.BOTH to "Keep both",
                            ),
                            selected = currentChoice,
                            onSelect = { choices = choices + (cf.path to it) },
                        )
                    }
                }
            }
        }
        Button(
            onClick = { viewModel.resolveGitConflicts(review, choices) },
            shape = RoundedCornerShape(24.dp),
            modifier = Modifier.fillMaxWidth().padding(16.dp).height(50.dp),
        ) { Text("Apply resolutions & sync") }
    }
}

@Composable
private fun RemoveVaultConfirmDialog(impact: VaultRemovalImpact, viewModel: TolariaViewModel) {
    var deleteLocalCopy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Remove \"${impact.vault.label}\"?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("This removes the vault from Tolaria's vault list.")
                if (impact.ownsCopyOnDisk) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { deleteLocalCopy = !deleteLocalCopy }) {
                        Checkbox(checked = deleteLocalCopy, onCheckedChange = { deleteLocalCopy = it })
                        Text("Also delete local files on this device")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { viewModel.confirmRemoveVault(impact.vault.id, deleteLocalCopy) }) {
                Text("Remove", color = MaterialTheme.colorScheme.error)
            }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun RenameVaultDialog(vaultId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val existing = state.catalog.allEntries().firstOrNull { it.id == vaultId } ?: return
    var label by remember(vaultId) { mutableStateOf(existing.label) }
    var alias by remember(vaultId) { mutableStateOf(existing.alias.orEmpty()) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Rename vault") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = label, onValueChange = { label = it }, label = { Text("Vault name") }, singleLine = true)
                OutlinedTextField(value = alias, onValueChange = { alias = it }, label = { Text("Link alias (optional)") }, singleLine = true)
            }
        },
        confirmButton = {
            TextButton(onClick = { viewModel.renameVault(vaultId, label, alias.ifBlank { null }) }, enabled = label.isNotBlank()) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CustomizeListSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val vis = snapshot.vaultConfig.resolvedFileVisibility()
    val scope = state.activeScope

    val currentFields: List<String> = remember(snapshot, scope) {
        when (scope) {
            CollectionScope.Inbox -> snapshot.vaultConfig.inbox?.noteListProperties ?: emptyList()
            CollectionScope.AllNotes -> snapshot.vaultConfig.allNotes?.noteListProperties ?: emptyList()
            is CollectionScope.TypeScope -> snapshot.typeDefinitions[scope.typeName]?.listPropertiesDisplay.orEmpty()
            is CollectionScope.SavedViewScope -> snapshot.views.firstOrNull { it.id == scope.viewId }?.definition?.listPropertiesDisplay.orEmpty()
            else -> emptyList()
        }
    }
    val availableFields: List<Pair<String, String>> = remember(snapshot, scope, currentFields) {
        val dynamic = NoteLibraryEngine.availableDisplayPropertyFields(snapshot, scope).toMutableList()
        currentFields.forEach { key ->
            if (dynamic.none { it.first.equals(key, ignoreCase = true) }) {
                dynamic.add(key to key.replace('_', ' ').replaceFirstChar { it.uppercase() })
            }
        }
        dynamic
    }
    var selected by remember(currentFields) { mutableStateOf(currentFields.toList()) }

    fun persistFields(next: List<String>) {
        selected = next
        when (scope) {
            CollectionScope.AllNotes ->
                viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, next))
            is CollectionScope.TypeScope ->
                viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateTypeDefinition(scope.typeName, TypeDefinitionPatch(listPropertiesDisplay = next)))
            is CollectionScope.SavedViewScope -> {
                val existing = snapshot.views.firstOrNull { it.id == scope.viewId }
                if (existing != null) {
                    viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateView(existing.id, existing.definition.copy(listPropertiesDisplay = next)))
                }
            }
            else ->
                viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.INBOX, next))
        }
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = "Customize list",
            onClose = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { persistFields(emptyList()); viewModel.setPreviewLines(1); viewModel.setShowThumbnails(true) }) {
                    Text("Reset")
                }
            },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Preview lines", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeSegmentRow(
                        options = listOf(1 to "1", 2 to "2", 3 to "3"),
                        selected = state.settings.previewLines,
                        onSelect = { viewModel.setPreviewLines(it) },
                    )
                }
                GroupedCardDivider(startIndent = 16.dp)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Show thumbnails", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeToggleSwitch(checked = state.settings.showThumbnails, onCheckedChange = { viewModel.setShowThumbnails(it) })
                }
            }

            SectionHeadingLabel(text = "Show properties on rows")
            val chipColors = tolariaFilterChipColors()
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                availableFields.forEach { (key, label) ->
                    val isSelected = selected.any { it.equals(key, ignoreCase = true) }
                    FilterChip(
                        selected = isSelected,
                        onClick = {
                            val next = if (isSelected) selected.filterNot { it.equals(key, ignoreCase = true) } else selected + key
                            persistFields(next)
                        },
                        colors = chipColors,
                        label = { Text(label) },
                    )
                }
            }

            if (state.activeScope == CollectionScope.AllNotes) {
                SectionHeadingLabel(text = "Files in All Notes")
                GroupedCardContainer {
                    SettingsToggleRow(
                        title = "Show images",
                        subtitle = "PNG, JPG, WebP, SVG files in vault",
                        checked = vis.images,
                        onCheckedChange = {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(images = it)))
                        },
                    )
                    GroupedCardDivider(startIndent = 16.dp)
                    SettingsToggleRow(
                        title = "Show PDFs",
                        subtitle = "PDF documents in vault",
                        checked = vis.pdfs,
                        onCheckedChange = {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(pdfs = it)))
                        },
                    )
                    GroupedCardDivider(startIndent = 16.dp)
                    SettingsToggleRow(
                        title = "Show other & text files",
                        subtitle = ".txt, .json, .csv, and binary files",
                        checked = vis.unsupported,
                        onCheckedChange = {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(unsupported = it)))
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun SavedViewEditorScreen(
    overlay: ActiveOverlay.ViewEditor,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val existing = overlay.editingViewId?.let { id -> state.snapshot?.views?.firstOrNull { it.id == id } }
    val firstCond = existing?.definition?.filters?.nodes?.filterIsInstance<FilterCondition>()?.firstOrNull()
    val initTypeChip = overlay.initialFilterChips.firstOrNull { it.startsWith("type:") }?.removePrefix("type:")
    var name by remember(overlay) { mutableStateOf(existing?.definition?.name ?: overlay.initialQuery.ifBlank { initTypeChip.orEmpty() }) }
    var isKanban by remember(overlay) { mutableStateOf(existing?.definition?.kanban != null) }
    var groupBy by remember(overlay) { mutableStateOf(existing?.definition?.kanban?.groupBy ?: "status") }
    var filterField by remember(overlay) { mutableStateOf(firstCond?.field ?: if (initTypeChip != null) "type" else "type") }
    var filterOp by remember(overlay) { mutableStateOf(firstCond?.op ?: FilterOp.EQUALS) }
    var filterValue by remember(overlay) { mutableStateOf(firstCond?.value?.toString() ?: initTypeChip.orEmpty()) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = if (existing == null) "Save view" else "Edit view",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(
                    enabled = name.trim().isNotEmpty(),
                    onClick = {
                        val nodes = if (filterValue.isNotBlank() || !filterOp.needsValue) {
                            listOf(FilterCondition(filterField.trim(), filterOp, filterValue.ifBlank { null }))
                        } else emptyList()
                        val def = SavedViewDefinition(
                            name = name.trim(),
                            sort = existing?.definition?.sort ?: "modified:desc",
                            filters = FilterGroup(matchAll = true, nodes = nodes),
                            kanban = if (isKanban) KanbanPresentation(groupBy = groupBy.ifBlank { "status" }) else null,
                        )
                        val edit = if (existing == null) WorkspaceEdit.CreateView(def) else WorkspaceEdit.UpdateView(existing.id, def)
                        viewModel.applyWorkspaceEdit(edit, if (existing == null) "Created view ${def.name}" else "Saved view ${def.name}")
                        viewModel.popOverlay()
                    },
                ) { Text("Save") }
            },
        )
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("View name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            SectionHeadingLabel(text = "Layout", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
            PrototypeSegmentRow(
                options = listOf(false to "List", true to "Board"),
                selected = isKanban,
                onSelect = { isKanban = it },
            )
            if (isKanban) {
                OutlinedTextField(value = groupBy, onValueChange = { groupBy = it }, label = { Text("Group by field") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            }
            SectionHeadingLabel(text = "Filter rule", modifier = Modifier.padding(start = 4.dp, top = 4.dp))
            OutlinedTextField(value = filterField, onValueChange = { filterField = it }, label = { Text("Field (type, status, tags, folder…)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            val opChipColors = tolariaFilterChipColors()
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(FilterOp.EQUALS, FilterOp.CONTAINS, FilterOp.NOT_EQUALS, FilterOp.IS_NOT_EMPTY).forEach { op ->
                    FilterChip(selected = filterOp == op, onClick = { filterOp = op }, colors = opChipColors, label = { Text(op.label) })
                }
            }
            if (filterOp.needsValue) {
                OutlinedTextField(value = filterValue, onValueChange = { filterValue = it }, label = { Text("Value") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun FolderCreateDialog(
    parentPath: String?,
    moveCurrentNoteAfter: Boolean,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text(if (parentPath == null) "New folder" else "New folder in $parentPath") },
        text = { OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Folder name") }, singleLine = true) },
        confirmButton = {
            TextButton(onClick = {
                val clean = name.trim()
                if (clean.isNotEmpty()) {
                    val fullPath = if (parentPath.isNullOrBlank()) clean else "$parentPath/$clean"
                    val currentId = state.selectedNote?.id
                    if (moveCurrentNoteAfter && currentId != null) {
                        viewModel.applyWorkspaceEdit(
                            WorkspaceEdit.BulkEdit(
                                listOf(
                                    WorkspaceEdit.CreateFolder(clean, parentPath),
                                    WorkspaceEdit.MoveNoteToFolder(currentId, fullPath),
                                ),
                            ),
                            "Created & moved to $clean",
                        )
                    } else {
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.CreateFolder(clean, parentPath), "Created folder $clean")
                    }
                    viewModel.popOverlay()
                }
            }) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun FolderRenameDialog(folderPath: String, viewModel: TolariaViewModel) {
    var name by remember(folderPath) { mutableStateOf(folderPath.substringAfterLast('/')) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Rename folder") },
        text = { OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("New folder name") }, singleLine = true) },
        confirmButton = {
            TextButton(onClick = {
                if (name.trim().isNotEmpty()) {
                    viewModel.applyWorkspaceEdit(WorkspaceEdit.RenameFolder(folderPath, name.trim()), "Renamed folder")
                    viewModel.popOverlay()
                }
            }) { Text("Rename") }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun RenameNoteDialog(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val note = state.snapshot?.noteById(noteId) ?: return
    var stem by remember(noteId) { mutableStateOf(note.filename.removeSuffix(".md")) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Rename file") },
        text = { OutlinedTextField(value = stem, onValueChange = { stem = it }, label = { Text("File name") }, singleLine = true) },
        confirmButton = {
            TextButton(onClick = {
                if (stem.trim().isNotEmpty()) {
                    viewModel.applyWorkspaceEdit(WorkspaceEdit.RenameNoteFile(noteId, stem.trim()), "Renamed file")
                    viewModel.popOverlay()
                }
            }) { Text("Rename") }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun MoveNoteDialog(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val folders = listOf("") + state.snapshot?.folderPaths.orEmpty()
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Move to folder", onClose = { viewModel.popOverlay() })
        Column(modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
            GroupedCardContainer {
                folders.distinct().forEachIndexed { idx, f ->
                    if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                    PrototypeChoiceRow(
                        title = if (f.isEmpty()) "Inbox (Vault root)" else f,
                        icon = if (f.isEmpty()) PhosphorIcons.Tray else PhosphorIcons.Folder,
                        onClick = {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveNoteToFolder(noteId, f), if (f.isEmpty()) "Moved to Inbox" else "Moved to $f")
                            viewModel.popOverlay()
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun SourceBlockEditorModal(blockKey: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val block = remember(blockKey, state.editor.draftText) {
        MarkdownSourceBlocks.readBlocks(state.editor.draftText).firstOrNull { it.key == blockKey }
    }
    var content by remember(blockKey) { mutableStateOf(block?.content.orEmpty()) }
    var language by remember(blockKey) { mutableStateOf(block?.language.orEmpty()) }

    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Edit ${block?.kind?.name?.lowercase() ?: "source"} block") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(value = language, onValueChange = { language = it }, label = { Text("Language") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = content, onValueChange = { content = it }, label = { Text("Source") }, minLines = 5, maxLines = 12, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = { TextButton(onClick = { viewModel.updateSourceBlock(blockKey, content, language.ifBlank { null }) }) { Text("Save") } },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun TableEditorModal(tableKey: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val table = remember(tableKey, state.editor.draftText) {
        MarkdownTables.readTables(state.editor.draftText).firstOrNull { it.key == tableKey }
    }
    var csvText by remember(tableKey) {
        val initial = buildList {
            table?.headers?.let { add(it.joinToString(" | ")) }
            table?.rows?.forEach { add(it.joinToString(" | ")) }
        }.joinToString("\n")
        mutableStateOf(initial)
    }

    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Edit Markdown table") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Edit rows separated by | (first row is header).", style = MaterialTheme.typography.labelMedium)
                OutlinedTextField(value = csvText, onValueChange = { csvText = it }, minLines = 5, maxLines = 12, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val parsedRows = csvText.lines().filter { it.isNotBlank() }.map { line -> line.split("|").map { it.trim() } }
                    if (parsedRows.isNotEmpty()) {
                        val hdrs = parsedRows.first()
                        val body = parsedRows.drop(1).map { r -> List(hdrs.size) { i -> r.getOrElse(i) { "" } } }
                        viewModel.updateMarkdownTable(tableKey, hdrs, body, List(hdrs.size) { TableAlignment.LEFT })
                    } else viewModel.popOverlay()
                },
            ) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun WhiteboardEditorModal(boardKey: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val board = remember(boardKey, state.editor.draftText) {
        TldrawWhiteboards.readWhiteboards(state.editor.draftText).firstOrNull { it.key == boardKey }
    }
    var width by remember(boardKey) { mutableStateOf(board?.width ?: "100%") }
    var height by remember(boardKey) { mutableStateOf(board?.height ?: "520") }
    var json by remember(boardKey) { mutableStateOf(board?.snapshotJson ?: "{}") }

    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Whiteboard properties") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = width, onValueChange = { width = it }, label = { Text("Width") }, singleLine = true, modifier = Modifier.weight(1f))
                    OutlinedTextField(value = height, onValueChange = { height = it }, label = { Text("Height") }, singleLine = true, modifier = Modifier.weight(1f))
                }
                OutlinedTextField(value = json, onValueChange = { json = it }, label = { Text("tldraw snapshot JSON") }, minLines = 4, maxLines = 10, modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = { TextButton(onClick = { viewModel.updateWhiteboard(boardKey, width, height, json) }) { Text("Save") } },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

/**
 * Exact 4-tile Color swatch row matching `settings.png`: Tolaria | Jade | Iris | Clay.
 */
@Composable
private fun PaletteSwatchRow(
    selected: ColorPalettePreset,
    isDark: Boolean,
    onSelect: (ColorPalettePreset) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val presets = listOf(
        Triple(ColorPalettePreset.TOLARIA, "Tolaria", if (isDark) Color(0xFF8AB2FF) else TolariaPalette.Blue500),
        Triple(ColorPalettePreset.JADE, "Jade", if (isDark) Color(0xFF7ED9C6) else Color(0xFF006A5D)),
        Triple(ColorPalettePreset.IRIS, "Iris", if (isDark) Color(0xFFCFBDFF) else Color(0xFF6448AB)),
        Triple(ColorPalettePreset.CLAY, "Clay", if (isDark) Color(0xFFFFB591) else Color(0xFF944622)),
    )
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        presets.forEach { (preset, label, dotColor) ->
            val isSelected = selected == preset || (preset == ColorPalettePreset.TOLARIA && selected == ColorPalettePreset.DYNAMIC)
            val corner by animateDpAsState(
                targetValue = if (isSelected) 24.dp else 10.dp,
                animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                label = "paletteTileCorner",
            )
            val interaction = remember { MutableInteractionSource() }
            Surface(
                modifier = Modifier
                    .weight(1f)
                    .height(62.dp)
                    .expressivePressScale(interaction, pressedScale = 0.94f)
                    .clip(RoundedCornerShape(corner))
                    .semantics { this.selected = isSelected }
                    .clickable(
                        interactionSource = interaction,
                        indication = LocalIndication.current,
                        onClick = { onSelect(preset) },
                    ),
                shape = RoundedCornerShape(corner),
                color = if (isSelected) MaterialTheme.colorScheme.primaryContainer else ext.well,
            ) {
                Column(
                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .clip(CircleShape)
                            .border(
                                width = if (isSelected) 2.dp else 0.dp,
                                color = if (isSelected) dotColor else Color.Transparent,
                                shape = CircleShape,
                            )
                            .padding(3.dp)
                            .clip(CircleShape)
                            .background(dotColor),
                    )
                    Spacer(Modifier.height(5.dp))
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelMedium.copy(
                            fontSize = 12.5.sp,
                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsToggleRow(title: String, subtitle: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp), color = ext.textHeading)
            Text(subtitle, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
        }
        PrototypeToggleSwitch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
