package md.tolaria.android.ui.overlays

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ViewQuilt
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudSync
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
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
import md.tolaria.android.core.markdown.TableOfContentsBuilder
import md.tolaria.android.core.markdown.TldrawWhiteboards
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ConflictChoice
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.model.FilterCondition
import md.tolaria.android.model.FilterGroup
import md.tolaria.android.model.FilterOp
import md.tolaria.android.model.GitConflictReview
import md.tolaria.android.model.KanbanPresentation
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
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.components.TolariaSegmentedSelector
import md.tolaria.android.ui.components.TypeGlyphBadge
import md.tolaria.android.ui.components.VaultAvatarBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.components.tolariaFilterChipColors
import md.tolaria.android.ui.theme.LocalTolariaColors

@Composable
fun WorkspaceOverlayHost(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onPickSafFolder: () -> Unit,
    onOpenBrowserUrl: (String) -> Unit,
) {
    when (val overlay = state.overlay) {
        ActiveOverlay.None -> Unit
        ActiveOverlay.CommandPalette -> CommandPaletteModal(state, viewModel)
        ActiveOverlay.VaultSwitcher -> VaultSwitcherSheet(state, viewModel)
        ActiveOverlay.VaultManager -> VaultManagerScreen(state, viewModel)
        ActiveOverlay.AddVault -> AddVaultSheet(viewModel, onPickSafFolder)
        ActiveOverlay.GitHubSignIn -> GitHubSignInScreen(state, viewModel, onOpenBrowserUrl)
        ActiveOverlay.GitHubRepos -> GitHubReposScreen(state, viewModel, onOpenBrowserUrl)
        ActiveOverlay.SyncStatus -> SyncStatusSheet(state, viewModel)
        ActiveOverlay.CommitAndSync -> CommitAndSyncSheet(state, viewModel)
        is ActiveOverlay.ConflictReview -> ConflictReviewScreen(overlay.review, viewModel)
        is ActiveOverlay.RemoveVaultConfirm -> RemoveVaultConfirmDialog(overlay.impact, viewModel)
        is ActiveOverlay.RenameVault -> RenameVaultDialog(overlay.vaultId, state, viewModel)
        ActiveOverlay.Settings -> SettingsFullScreen(state, viewModel)
        ActiveOverlay.Outline -> OutlineSheet(state, viewModel)
        ActiveOverlay.CustomizeList -> CustomizeListSheet(state, viewModel)
        is ActiveOverlay.ViewEditor -> SavedViewEditorScreen(overlay.editingViewId, state, viewModel)
        is ActiveOverlay.TypeEditor -> TypeDefinitionEditorScreen(overlay.editingTypeName, state, viewModel)
        is ActiveOverlay.FolderCreate -> FolderCreateDialog(overlay.parentPath, viewModel)
        is ActiveOverlay.FolderRename -> FolderRenameDialog(overlay.folderPath, viewModel)
        is ActiveOverlay.RenameNote -> RenameNoteDialog(overlay.noteId, state, viewModel)
        is ActiveOverlay.MoveNote -> MoveNoteDialog(overlay.noteId, state, viewModel)
        is ActiveOverlay.SourceBlockEditor -> SourceBlockEditorModal(overlay.blockKey, state, viewModel)
        is ActiveOverlay.TableEditor -> TableEditorModal(overlay.tableKey, state, viewModel)
        is ActiveOverlay.WhiteboardEditor -> WhiteboardEditorModal(overlay.boardKey, state, viewModel)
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
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .clickable(enabled = false) {},
            shape = RoundedCornerShape(28.dp),
            color = ext.panel,
            tonalElevation = 8.dp,
            shadowElevation = 10.dp,
        ) {
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Command palette", style = MaterialTheme.typography.titleLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    IconButton(onClick = { viewModel.popOverlay() }, modifier = Modifier.size(40.dp)) {
                        Icon(Icons.Outlined.Close, contentDescription = "Close command palette")
                    }
                }
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("Type a command…") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
                    singleLine = true,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                Column(
                    modifier = Modifier
                        .heightIn(max = 390.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    if (matches.isEmpty()) {
                        Text(
                            text = "No matching commands",
                            style = MaterialTheme.typography.bodyMedium,
                            color = ext.textFaint,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 20.dp),
                        )
                    } else {
                        val grouped = remember(matches) {
                            CommandGroup.entries.mapNotNull { grp ->
                                val groupCmds = matches.filter { it.group == grp }
                                if (groupCmds.isEmpty()) null else grp to groupCmds
                            }
                        }
                        grouped.forEachIndexed { grpIdx, (group, groupCmds) ->
                            if (grpIdx > 0) {
                                Spacer(Modifier.height(6.dp))
                            }
                            Text(
                                text = group.label,
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier
                                    .semantics { heading() }
                                    .padding(horizontal = 12.dp, vertical = 4.dp),
                            )
                            val groupIcon = when (group) {
                                CommandGroup.NAVIGATION -> Icons.Outlined.Explore
                                CommandGroup.NOTE -> Icons.Outlined.EditNote
                                CommandGroup.VIEW -> Icons.AutoMirrored.Outlined.ViewQuilt
                                CommandGroup.SETTINGS -> Icons.Outlined.Tune
                            }
                            groupCmds.forEach { cmd ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(14.dp))
                                        .clickable { viewModel.executeCommand(cmd.id) }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Icon(
                                        imageVector = groupIcon,
                                        contentDescription = null,
                                        tint = ext.textSecondary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Text(
                                        text = cmd.label,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = ext.textHeading,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    if (cmd.shortcutHint != null) {
                                        Surface(shape = RoundedCornerShape(8.dp), color = ext.well) {
                                            Text(
                                                text = cmd.shortcutHint,
                                                style = MaterialTheme.typography.labelMedium,
                                                color = ext.textSecondary,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                            )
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
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun VaultSwitcherSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val vaults = state.catalog.allEntries()

    ModalBottomSheet(
        onDismissRequest = { viewModel.popOverlay() },
        containerColor = ext.panel,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Vaults", style = MaterialTheme.typography.titleLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.VaultManager) }) { Text("Manage") }
            }

            GroupedCardContainer {
                vaults.forEachIndexed { idx, vault ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(ext.tile)
                            .clickable { viewModel.switchVault(vault.id) }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        VaultAvatarBadge(vaultName = vault.label, index = idx)
                        Column(modifier = Modifier.weight(1f)) {
                            Text(vault.label, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                            Text(
                                text = if (vault.isGit) "GitHub · ${vault.location.substringAfter("github.com/")}" else "Local on device",
                                style = MaterialTheme.typography.labelMedium,
                                color = ext.textSecondary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (vault.isActive) {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(
                                        Icons.Outlined.Check,
                                        contentDescription = "Active vault",
                                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Text(
                                        text = "Active",
                                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    )
                                }
                            }
                        } else {
                            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = ext.textFaint)
                        }
                    }
                }
            }

            val addVaultInteraction = remember { MutableInteractionSource() }
            Button(
                onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) },
                interactionSource = addVaultInteraction,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
                    .expressivePressScale(addVaultInteraction),
                shape = RoundedCornerShape(24.dp),
            ) {
                Icon(Icons.Outlined.Add, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text("Add vault")
            }
        }
    }
}

@Composable
private fun VaultManagerScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val vaults = state.catalog.allEntries()

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = "Manage vaults", onBack = { viewModel.popOverlay() }) {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) }) { Text("Add") }
            }
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(vaults, key = { it.id }) { vault ->
                    Surface(shape = RoundedCornerShape(20.dp), color = ext.tile) {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            VaultAvatarBadge(vaultName = vault.label, index = vaults.indexOf(vault))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(vault.label, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                                Text(
                                    text = buildString {
                                        append(if (vault.isGit) "GitHub" else "Local")
                                        if (!vault.alias.isNullOrBlank()) append(" · @${vault.alias}")
                                        if (vault.isActive) append(" · Active")
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = ext.textSecondary,
                                )
                            }
                            IconButton(onClick = { viewModel.pushOverlay(ActiveOverlay.RenameVault(vault.id)) }) {
                                Icon(Icons.Outlined.Edit, contentDescription = "Rename ${vault.label}")
                            }
                            IconButton(onClick = { viewModel.requestRemoveVault(vault) }) {
                                Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove ${vault.label}", tint = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun AddVaultSheet(viewModel: TolariaViewModel, onPickSafFolder: () -> Unit) {
    val ext = LocalTolariaColors.current
    var showCreateLocal by remember { mutableStateOf(false) }
    var newVaultName by remember { mutableStateOf("") }

    ModalBottomSheet(
        onDismissRequest = { viewModel.popOverlay() },
        containerColor = ext.panel,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Add a vault", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
            GroupedCardContainer {
                ActionListRow(
                    icon = Icons.Outlined.CloudSync,
                    title = "Connect GitHub repository",
                    subtitle = "Clone and sync a Markdown vault via Git",
                    onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubSignIn) },
                )
                ActionListRow(
                    icon = Icons.Outlined.FolderOpen,
                    title = "Import folder from device",
                    subtitle = "Copy an existing Markdown folder into app storage (SAF)",
                    onClick = onPickSafFolder,
                )
                ActionListRow(
                    icon = Icons.Outlined.Folder,
                    title = "Create local vault",
                    subtitle = "Start a new offline-only vault on this Android device",
                    onClick = { showCreateLocal = !showCreateLocal },
                )
            }
            if (showCreateLocal) {
                OutlinedTextField(value = newVaultName, onValueChange = { newVaultName = it }, label = { Text("Vault name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Button(onClick = { viewModel.createNewLocalVault(newVaultName) }, enabled = newVaultName.trim().isNotEmpty(), modifier = Modifier.fillMaxWidth()) {
                    Text("Create local vault")
                }
            }
        }
    }
}

@Composable
private fun GitHubSignInScreen(state: WorkspaceUiState, viewModel: TolariaViewModel, onOpenBrowserUrl: (String) -> Unit) {
    val ext = LocalTolariaColors.current
    val clipboard = LocalClipboardManager.current

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = "Connect GitHub", onBack = { viewModel.cancelGitHubSignIn(); viewModel.popOverlay() })
            Column(modifier = Modifier.fillMaxSize().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                if (state.githubSession != null) {
                    Surface(shape = RoundedCornerShape(20.dp), color = ext.tile) {
                        Column(modifier = Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Signed in as @${state.githubSession.login}", style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                            Text("Your GitHub token is encrypted in Android Keystore.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubRepos) }) { Text("Choose repository") }
                                OutlinedButton(onClick = { viewModel.signOutGitHub() }) { Text("Sign out") }
                            }
                            if (state.githubSession.provider == "github-app") {
                                OutlinedButton(
                                    onClick = { onOpenBrowserUrl("https://github.com/settings/installations") },
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Icon(Icons.Outlined.OpenInBrowser, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Configure repositories on GitHub")
                                }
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
                                    }) {
                                        Icon(Icons.Outlined.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Copy code")
                                    }
                                    Button(onClick = { onOpenBrowserUrl(code.verificationUri) }) {
                                        Icon(Icons.Outlined.OpenInBrowser, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Open GitHub")
                                    }
                                }
                                Text("Waiting for GitHub authorization…", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                            }
                        }
                    } else {
                        Button(onClick = { viewModel.startGitHubDeviceSignIn() }, enabled = !state.githubLoading, modifier = Modifier.fillMaxWidth()) {
                            if (state.githubLoading) CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            else Text("Sign in with GitHub")
                        }
                    }
                    if (state.githubError != null) {
                        Text(state.githubError, style = MaterialTheme.typography.bodyMedium, color = ext.errorText)
                    }
                    HorizontalDivider(color = ext.line)
                    OutlinedButton(onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubRepos) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Clone public GitHub URL without sign-in")
                    }
                }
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

    // Automatically refresh repositories when returning from GitHub installation settings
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

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = "Clone GitHub vault", onBack = { viewModel.clearCloneError(); viewModel.popOverlay() }) {
                if (state.githubSession != null) {
                    IconButton(onClick = { viewModel.loadGitHubRepositories() }, enabled = !state.githubLoading) {
                        Icon(Icons.Outlined.Refresh, contentDescription = "Refresh repositories")
                    }
                }
            }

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
                            LinearProgressIndicator(
                                progress = { (p.completed.toFloat() / p.total.toFloat()).coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        } else {
                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        }
                        TextButton(onClick = { viewModel.cancelClone() }) { Text("Cancel clone") }
                    }
                }
            }

            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = directUrl,
                    onValueChange = {
                        directUrl = it
                        if (state.cloneError != null) viewModel.clearCloneError()
                    },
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
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Clone repository URL")
                }
                if (state.cloneError != null) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = ext.errorBg,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = state.cloneError,
                            style = MaterialTheme.typography.bodyMedium,
                            color = ext.errorText,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                }
            }

            if (state.githubSession != null) {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    placeholder = { Text("Filter your repositories…") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                )

                when {
                    state.githubLoading && state.githubRepos.isEmpty() -> {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                CircularProgressIndicator()
                                Text("Loading your GitHub repositories…", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                            }
                        }
                    }

                    state.githubError != null && state.githubRepos.isEmpty() -> {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(20.dp), contentAlignment = Alignment.TopCenter) {
                            Surface(shape = RoundedCornerShape(20.dp), color = ext.tile, modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Text("Couldn't load repositories", style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                                    Text(state.githubError, style = MaterialTheme.typography.bodyMedium, color = ext.errorText)
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Button(onClick = { viewModel.loadGitHubRepositories() }) { Text("Retry") }
                                        OutlinedButton(onClick = { viewModel.signOutGitHub(); viewModel.popOverlay() }) { Text("Sign in again") }
                                    }
                                }
                            }
                        }
                    }

                    state.githubRepos.isEmpty() && state.githubReposLoaded -> {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(20.dp), contentAlignment = Alignment.TopCenter) {
                            Surface(shape = RoundedCornerShape(20.dp), color = ext.tile, modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    Text(
                                        text = "No accessible repositories yet",
                                        style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                                        color = ext.textHeading,
                                    )
                                    Text(
                                        text = "Tolaria connects as a GitHub App so you control exactly which repositories it can access. Install or grant repository access in GitHub settings, then return here.",
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = ext.textSecondary,
                                    )
                                    Button(
                                        onClick = { onOpenBrowserUrl("https://github.com/settings/installations") },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Icon(Icons.Outlined.OpenInBrowser, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Configure repositories on GitHub")
                                    }
                                    OutlinedButton(
                                        onClick = { viewModel.loadGitHubRepositories() },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Icon(Icons.Outlined.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Refresh list")
                                    }
                                }
                            }
                        }
                    }

                    filtered.isEmpty() && search.isNotBlank() -> {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.TopCenter) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("No repositories match \"$search\"", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                                TextButton(onClick = { search = "" }) { Text("Clear filter") }
                            }
                        }
                    }

                    else -> {
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            contentPadding = PaddingValues(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(filtered, key = { it.id }) { repo ->
                                val owner = repo.fullName.substringBefore('/', "")
                                val repoName = repo.fullName.substringAfter('/', repo.fullName)
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = ext.tile,
                                    modifier = Modifier.fillMaxWidth().clickable(enabled = state.cloneProgress == null) {
                                        focusManager.clearFocus()
                                        keyboard?.hide()
                                        viewModel.cloneGitHubRepository(repo.cloneUrl, repoName)
                                    },
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(38.dp)
                                                .clip(CircleShape)
                                                .background(MaterialTheme.colorScheme.primaryContainer),
                                            contentAlignment = Alignment.Center,
                                        ) {
                                            Icon(
                                                imageVector = if (repo.isPrivate) Icons.Outlined.Lock else Icons.Outlined.Public,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                                modifier = Modifier.size(18.dp),
                                            )
                                        }
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(repoName, style = MaterialTheme.typography.titleMedium, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                text = "$owner · ${if (repo.isPrivate) "Private" else "Public"}",
                                                style = MaterialTheme.typography.labelMedium,
                                                color = ext.textSecondary,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = ext.textFaint)
                                    }
                                }
                            }
                            if (state.githubSession.provider == "github-app") {
                                item(key = "configure-installations-footer") {
                                    OutlinedButton(
                                        onClick = { onOpenBrowserUrl("https://github.com/settings/installations") },
                                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                                    ) {
                                        Icon(Icons.Outlined.OpenInBrowser, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Missing a repo? Configure access on GitHub")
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SyncStatusSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val active = state.catalog.activeSummary()
    val rec = state.syncRecord

    ModalBottomSheet(
        onDismissRequest = { viewModel.popOverlay() },
        containerColor = ext.panel,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(active?.label ?: "Sync status", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
            Surface(shape = RoundedCornerShape(18.dp), color = ext.tile) {
                Column(modifier = Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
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
                        colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text("Review & resolve conflicts") }
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = { viewModel.pushOverlay(ActiveOverlay.CommitAndSync) }, modifier = Modifier.weight(1f)) { Text("Commit") }
                        Button(
                            onClick = { viewModel.popOverlay(); viewModel.triggerManualSync() },
                            enabled = !state.isSyncing,
                            modifier = Modifier.weight(1f),
                        ) { Text("Sync now") }
                    }
                }
            } else {
                OutlinedButton(onClick = { viewModel.pushOverlay(ActiveOverlay.AddVault) }, modifier = Modifier.fillMaxWidth()) {
                    Text("Connect a GitHub vault")
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun CommitAndSyncSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var message by remember { mutableStateOf("Update notes from Android") }

    ModalBottomSheet(onDismissRequest = { viewModel.popOverlay() }, containerColor = ext.panel, shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Commit changes", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
            Text(
                "${state.syncRecord.pendingPaths.size.coerceAtLeast(1)} pending change(s) ready to commit before syncing with GitHub.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )
            OutlinedTextField(value = message, onValueChange = { message = it }, label = { Text("Commit message") }, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { viewModel.commitLocalAndOptionalSync(message, syncAfter = false) }, enabled = message.isNotBlank(), modifier = Modifier.weight(1f)) { Text("Commit locally") }
                Button(onClick = { viewModel.commitLocalAndOptionalSync(message, syncAfter = true) }, enabled = message.isNotBlank(), modifier = Modifier.weight(1f)) { Text("Commit & Sync") }
            }
        }
    }
}

@Composable
private fun ConflictReviewScreen(review: GitConflictReview, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var choices by remember(review) { mutableStateOf(review.files.associate { it.path to ConflictChoice.BOTH }) }

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = "Resolve sync conflicts", onBack = { viewModel.popOverlay() })
            LazyColumn(modifier = Modifier.weight(1f), contentPadding = PaddingValues(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(review.files, key = { it.path }) { cf ->
                    val currentChoice = choices[cf.path] ?: ConflictChoice.BOTH
                    Surface(shape = RoundedCornerShape(18.dp), color = ext.tile) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(cf.path, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                            TolariaSegmentedSelector(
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
            Button(onClick = { viewModel.resolveGitConflicts(review, choices) }, modifier = Modifier.fillMaxWidth().padding(16.dp)) {
                Text("Apply resolutions & sync")
            }
        }
    }
}

@Composable
private fun RemoveVaultConfirmDialog(impact: VaultRemovalImpact, viewModel: TolariaViewModel) {
    var deleteLocalCopy by remember { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        icon = { Icon(Icons.Outlined.Warning, contentDescription = null, tint = MaterialTheme.colorScheme.error) },
        title = { Text("Remove \"${impact.vault.label}\"?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    when {
                        impact.statusUncertain -> "Unable to confirm Git status. Removing may lose uncommitted changes if you delete the local copy."
                        impact.uncommittedCount > 0 -> "This vault has ${impact.uncommittedCount} uncommitted file(s)."
                        impact.vault.isGit -> "Remove this Git vault from Tolaria. Your GitHub remote repository is never deleted."
                        else -> "Remove this local vault from your list."
                    },
                )
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.clickable { deleteLocalCopy = !deleteLocalCopy }) {
                    Checkbox(checked = deleteLocalCopy, onCheckedChange = { deleteLocalCopy = it })
                    Text("Also delete local copy on device")
                }
            }
        },
        confirmButton = { TextButton(onClick = { viewModel.confirmRemoveVault(impact.vault.id, deleteLocalCopy) }) { Text("Remove", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@Composable
private fun RenameVaultDialog(vaultId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val vault = state.catalog.allEntries().firstOrNull { it.id == vaultId } ?: return
    var label by remember(vaultId) { mutableStateOf(vault.label) }
    var alias by remember(vaultId) { mutableStateOf(vault.alias.orEmpty()) }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Edit vault") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(value = label, onValueChange = { label = it }, label = { Text("Vault name") }, singleLine = true)
                OutlinedTextField(value = alias, onValueChange = { alias = it }, label = { Text("Deep-link alias") }, singleLine = true)
            }
        },
        confirmButton = { TextButton(onClick = { viewModel.renameVault(vaultId, label, alias.ifBlank { null }) }) { Text("Save") } },
        dismissButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SettingsFullScreen(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val settings = state.settings
    val diag = state.updateDiagnostics

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = "Settings", onBack = { viewModel.popOverlay() })
            Column(
                modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                SectionHeadingLabel(text = "Sync & Vaults")
                GroupedCardContainer {
                    ActionListRow(
                        icon = Icons.Outlined.Folder,
                        title = "Manage vaults",
                        subtitle = state.catalog.activeSummary()?.label ?: "No active vault",
                        onClick = { viewModel.pushOverlay(ActiveOverlay.VaultManager) },
                    )
                    ActionListRow(
                        icon = Icons.Outlined.CloudSync,
                        title = "GitHub account",
                        subtitle = state.githubSession?.let { "Signed in as @${it.login}" } ?: "Not connected",
                        onClick = { viewModel.pushOverlay(ActiveOverlay.GitHubSignIn) },
                    )
                    SettingsToggleRow(
                        title = "AutoGit sync",
                        subtitle = "Automatically checkpoint and sync Git vaults after 30 s idle",
                        checked = settings.autoGit,
                        onCheckedChange = { viewModel.setAutoGit(it) },
                    )
                }

                SectionHeadingLabel(text = "Appearance")
                GroupedCardContainer {
                    Column(modifier = Modifier.fillMaxWidth().background(ext.tile).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Theme", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        TolariaSegmentedSelector(
                            options = listOf(
                                ThemeMode.SYSTEM to "System",
                                ThemeMode.LIGHT to "Light",
                                ThemeMode.DARK to "Dark",
                            ),
                            selected = settings.theme,
                            onSelect = { viewModel.setThemeMode(it) },
                        )
                        Text("Color palette (Tolaria default)", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        PaletteSwatchRow(
                            selected = settings.palette,
                            isDark = ext.dark,
                            onSelect = { viewModel.setPalette(it) },
                        )
                        Text("List preview lines (${settings.previewLines})", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        TolariaSegmentedSelector(
                            options = listOf(1 to "1 line", 2 to "2 lines", 3 to "3 lines"),
                            selected = settings.previewLines,
                            onSelect = { viewModel.setPreviewLines(it) },
                        )
                    }
                    SettingsToggleRow(
                        title = "Show note thumbnails",
                        subtitle = "Display first local image on note cards",
                        checked = settings.showThumbnails,
                        onCheckedChange = { viewModel.setShowThumbnails(it) },
                    )
                }

                SectionHeadingLabel(text = "Editor")
                GroupedCardContainer {
                    Column(modifier = Modifier.fillMaxWidth().background(ext.tile).padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Typography", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        TolariaSegmentedSelector(
                            options = listOf(
                                EditorFontChoice.SYSTEM to "System Sans",
                                EditorFontChoice.SERIF to "Editorial Serif",
                            ),
                            selected = settings.editorFont,
                            onSelect = { viewModel.setEditorFont(it) },
                        )
                        Text("Text size (${settings.editorTextSizeSp} sp)", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        Slider(value = settings.editorTextSizeSp.toFloat(), onValueChange = { viewModel.setEditorTextSize(it.toInt()) }, valueRange = 14f..24f, steps = 9)
                        // Live Editor Typography Preview Card
                        val previewFamily = if (settings.editorFont == EditorFontChoice.SERIF) FontFamily.Serif else FontFamily.SansSerif
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = ext.paper,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    text = "LIVE PREVIEW",
                                    style = MaterialTheme.typography.labelMedium.copy(fontSize = 10.sp, letterSpacing = 0.8.sp, fontWeight = FontWeight.SemiBold),
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Text(
                                    text = "Quiet craft",
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        fontFamily = previewFamily,
                                        fontSize = (settings.editorTextSizeSp + 3).sp,
                                        fontWeight = FontWeight.SemiBold,
                                    ),
                                    color = ext.textHeading,
                                )
                                Text(
                                    text = "Plain Markdown notes stay fast, portable, and readable forever.",
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontFamily = previewFamily,
                                        fontSize = settings.editorTextSizeSp.sp,
                                        lineHeight = (settings.editorTextSizeSp * 1.45f).sp,
                                    ),
                                    color = ext.textSecondary,
                                )
                            }
                        }
                    }
                }

                SectionHeadingLabel(text = "Privacy & Telemetry (Opt-in)")
                GroupedCardContainer {
                    SettingsToggleRow(
                        title = "Product analytics",
                        subtitle = "Anonymous usage counts only; never note content or paths. Off by default.",
                        checked = settings.analytics,
                        onCheckedChange = { viewModel.setAnalyticsConsent(it) },
                    )
                    SettingsToggleRow(
                        title = "Crash reports",
                        subtitle = "Sanitized crash stack traces without breadcrumbs or note data. Off by default.",
                        checked = settings.crashReporting,
                        onCheckedChange = { viewModel.setCrashReportingConsent(it) },
                    )
                }

                SectionHeadingLabel(text = "Updates & Build Info")
                GroupedCardContainer {
                    Column(modifier = Modifier.fillMaxWidth().background(ext.tile).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Release channel", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                        TolariaSegmentedSelector(
                            options = listOf(
                                ReleaseChannel.STABLE to "Stable",
                                ReleaseChannel.ALPHA to "Alpha (opt-in)",
                            ),
                            selected = settings.updateChannel,
                            onSelect = { viewModel.setReleaseChannel(it) },
                        )
                        if (diag != null) {
                            Text(
                                text = "Version ${diag.versionName} (${diag.versionCode}) · Running ${diag.runningChannel.name.lowercase()} · ${diag.distribution}",
                                style = MaterialTheme.typography.labelMedium,
                                color = ext.textSecondary,
                            )
                            Text(text = diag.statusMessage, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OutlineSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val noteTitle = state.selectedNote?.title ?: "Outline"
    val entries = remember(noteTitle, state.editor.draftText) {
        TableOfContentsBuilder.flatten(TableOfContentsBuilder.build(noteTitle, state.editor.draftText))
    }

    ModalBottomSheet(onDismissRequest = { viewModel.popOverlay() }, containerColor = ext.panel) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Outline", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
            if (entries.isEmpty()) {
                Text("No headings in this note yet.", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
            } else {
                entries.forEach { entry ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .clickable { viewModel.popOverlay() }
                            .padding(start = ((entry.level - 1) * 14).dp, top = 8.dp, bottom = 8.dp, end = 8.dp),
                    ) {
                        Text(entry.title, style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun CustomizeListSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val vis = snapshot.vaultConfig.resolvedFileVisibility()
    val scope = state.activeScope

    val currentFields: List<String> = remember(snapshot, scope) {
        when (scope) {
            CollectionScope.Inbox -> snapshot.vaultConfig.inbox?.noteListProperties ?: listOf("type", "status", "tags")
            CollectionScope.AllNotes -> snapshot.vaultConfig.allNotes?.noteListProperties ?: listOf("type", "status", "tags")
            is CollectionScope.TypeScope -> snapshot.typeDefinitions[scope.typeName]?.listPropertiesDisplay.orEmpty().ifEmpty { listOf("status", "tags") }
            is CollectionScope.SavedViewScope -> snapshot.views.firstOrNull { it.id == scope.viewId }?.definition?.listPropertiesDisplay.orEmpty().ifEmpty { listOf("type", "status", "tags") }
            else -> snapshot.vaultConfig.inbox?.noteListProperties ?: listOf("type", "status", "tags")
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

    ModalBottomSheet(onDismissRequest = { viewModel.popOverlay() }, containerColor = ext.panel) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Customize list", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
                    Text(
                        text = "Properties found in ${scope.displayTitle} & vault (${availableFields.size})",
                        style = MaterialTheme.typography.labelMedium,
                        color = ext.textSecondary,
                    )
                }
                TextButton(
                    onClick = {
                        val defaults = if (scope is CollectionScope.TypeScope) listOf("status", "tags") else listOf("type", "status", "tags")
                        persistFields(defaults)
                    },
                ) { Text("Reset") }
            }

            Text("Displayed chips", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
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
                            val next = if (isSelected) {
                                selected.filterNot { it.equals(key, ignoreCase = true) }
                            } else {
                                selected + key
                            }
                            persistFields(next)
                        },
                        colors = chipColors,
                        label = { Text(label) },
                    )
                }
            }
            if (state.activeScope == CollectionScope.AllNotes) {
                HorizontalDivider(color = ext.line)
                Text("All Notes file visibility", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                SettingsToggleRow(
                    title = "Show images",
                    subtitle = "PNG, JPG, WebP, SVG files in vault",
                    checked = vis.images,
                    onCheckedChange = {
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(images = it)))
                    },
                )
                SettingsToggleRow(
                    title = "Show PDFs",
                    subtitle = "PDF documents in vault",
                    checked = vis.pdfs,
                    onCheckedChange = {
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(pdfs = it)))
                    },
                )
                SettingsToggleRow(
                    title = "Show other & text files",
                    subtitle = ".txt, .json, .csv, code, and binary files",
                    checked = vis.unsupported,
                    onCheckedChange = {
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePrimaryNoteListProperties(PrimaryListTarget.ALL_NOTES, selected, vis.copy(unsupported = it)))
                    },
                )
            }
        }
    }
}

@Composable
private fun SavedViewEditorScreen(editingViewId: String?, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val existing = editingViewId?.let { id -> state.snapshot?.views?.firstOrNull { it.id == id } }
    val firstCond = existing?.definition?.filters?.nodes?.filterIsInstance<FilterCondition>()?.firstOrNull()
    var name by remember(editingViewId) { mutableStateOf(existing?.definition?.name.orEmpty()) }
    var isKanban by remember(editingViewId) { mutableStateOf(existing?.definition?.kanban != null) }
    var groupBy by remember(editingViewId) { mutableStateOf(existing?.definition?.kanban?.groupBy ?: "status") }
    var filterField by remember(editingViewId) { mutableStateOf(firstCond?.field ?: "type") }
    var filterOp by remember(editingViewId) { mutableStateOf(firstCond?.op ?: FilterOp.EQUALS) }
    var filterValue by remember(editingViewId) { mutableStateOf(firstCond?.value?.toString().orEmpty()) }

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = if (existing == null) "New Saved View" else "Edit Saved View", onBack = { viewModel.popOverlay() }) {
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
            }
            Column(modifier = Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("View name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Text("Layout", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                TolariaSegmentedSelector(
                    options = listOf(false to "List", true to "Kanban board"),
                    selected = isKanban,
                    onSelect = { isKanban = it },
                )
                if (isKanban) {
                    OutlinedTextField(value = groupBy, onValueChange = { groupBy = it }, label = { Text("Group by field") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                }
                Text("Filter rule", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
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
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TypeDefinitionEditorScreen(editingTypeName: String?, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val existing = editingTypeName?.let { state.snapshot?.typeDefinitions?.get(it) }
    var name by remember(editingTypeName) { mutableStateOf(existing?.name.orEmpty()) }
    var label by remember(editingTypeName) { mutableStateOf(existing?.label.orEmpty()) }
    var selectedTone by remember(editingTypeName) { mutableStateOf(existing?.tone ?: Tone.BLUE) }
    var icon by remember(editingTypeName) { mutableStateOf(existing?.icon ?: "file-text") }

    Surface(modifier = Modifier.fillMaxSize(), color = ext.paper) {
        Column(modifier = Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            OverlayTopBar(title = if (existing == null) "New Type" else "Edit Type ${existing.name}", onBack = { viewModel.popOverlay() }) {
                TextButton(
                    enabled = name.trim().isNotEmpty(),
                    onClick = {
                        val cleanName = name.trim()
                        val patch = TypeDefinitionPatch(
                            label = label.trim().ifEmpty { null },
                            icon = icon.trim().ifEmpty { null },
                            color = selectedTone.name.lowercase(),
                            visible = true,
                        )
                        if (existing == null) {
                            viewModel.applyWorkspaceEdit(
                                WorkspaceEdit.BulkEdit(
                                    listOf(
                                        WorkspaceEdit.CreateTypeDefinition(cleanName),
                                        WorkspaceEdit.UpdateTypeDefinition(cleanName, patch),
                                    ),
                                ),
                                "Created Type $cleanName",
                            )
                        } else {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateTypeDefinition(existing.name, patch), "Saved Type $cleanName")
                        }
                        viewModel.popOverlay()
                    },
                ) { Text("Save") }
            }
            Column(modifier = Modifier.padding(16.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                // Live Type Glyph preview header
                Surface(shape = RoundedCornerShape(18.dp), color = ext.tile, modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        TypeGlyphBadge(
                            typeName = name.ifBlank { "Note" },
                            tone = selectedTone,
                            customIcon = icon.ifBlank { null },
                        )
                        Column {
                            Text(
                                text = label.ifBlank { name.ifBlank { "New Type" } },
                                style = MaterialTheme.typography.titleMedium,
                                color = ext.textHeading,
                            )
                            Text(
                                text = "Preview in note list & drawer",
                                style = MaterialTheme.typography.labelMedium,
                                color = ext.textSecondary,
                            )
                        }
                    }
                }
                OutlinedTextField(value = name, onValueChange = { name = it }, enabled = existing == null, label = { Text("Type name (singular)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = label, onValueChange = { label = it }, label = { Text("Plural sidebar label") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = icon, onValueChange = { icon = it }, label = { Text("Icon name or emoji") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Text("Accent tone", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary)
                val toneChipColors = tolariaFilterChipColors()
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Tone.entries.forEach { tone ->
                        FilterChip(
                            selected = selectedTone == tone,
                            onClick = { selectedTone = tone },
                            colors = toneChipColors,
                            leadingIcon = {
                                Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(ext.toneInk(tone)))
                            },
                            label = { Text(tone.name.lowercase().replaceFirstChar { it.uppercase() }) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun FolderCreateDialog(parentPath: String?, viewModel: TolariaViewModel) {
    var name by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text(if (parentPath == null) "New folder" else "New folder in $parentPath") },
        text = { OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Folder name") }, singleLine = true) },
        confirmButton = {
            TextButton(onClick = {
                if (name.trim().isNotEmpty()) {
                    viewModel.applyWorkspaceEdit(WorkspaceEdit.CreateFolder(name.trim(), parentPath), "Created folder ${name.trim()}")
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
    AlertDialog(
        onDismissRequest = { viewModel.popOverlay() },
        title = { Text("Move to folder") },
        text = {
            Column {
                folders.forEach { f ->
                    TextButton(
                        onClick = {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveNoteToFolder(noteId, f), if (f.isEmpty()) "Moved to root" else "Moved to $f")
                            viewModel.popOverlay()
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(if (f.isEmpty()) "Vault root" else f, modifier = Modifier.fillMaxWidth()) }
                }
            }
        },
        confirmButton = { TextButton(onClick = { viewModel.popOverlay() }) { Text("Cancel") } },
    )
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

@Composable
private fun OverlayTopBar(title: String, onBack: () -> Unit, actions: (@Composable () -> Unit)? = null) {
    val ext = LocalTolariaColors.current
    Row(modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back")
        }
        Text(title, style = MaterialTheme.typography.titleLarge, color = ext.textHeading, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions?.invoke()
    }
}

@Composable
private fun PaletteSwatchRow(
    selected: ColorPalettePreset,
    isDark: Boolean,
    onSelect: (ColorPalettePreset) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val items = listOf(
        Triple(ColorPalettePreset.TOLARIA, "Tolaria", if (isDark) Color(0xFF191713) to Color(0xFF7EA9FF) else Color(0xFFF3F2EE) to Color(0xFF155DFF)),
        Triple(ColorPalettePreset.DYNAMIC, "Dynamic", if (isDark) Color(0xFF181C24) to Color(0xFF8AB4F8) else Color(0xFFEEF3FA) to Color(0xFF2D6CDF)),
        Triple(ColorPalettePreset.JADE, "Jade", if (isDark) Color(0xFF131B16) to Color(0xFF7AD4A6) else Color(0xFFEEF3EF) to Color(0xFF1F7A52)),
        Triple(ColorPalettePreset.IRIS, "Iris", if (isDark) Color(0xFF181620) to Color(0xFFB7A6FF) else Color(0xFFF1EFF7) to Color(0xFF5F4BB6)),
        Triple(ColorPalettePreset.CLAY, "Clay", if (isDark) Color(0xFF1E1815) to Color(0xFFF2A582) else Color(0xFFF5EFEA) to Color(0xFFB85A34)),
    )
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items.forEach { (preset, label, colors) ->
            val isSelected = selected == preset
            val interaction = remember { MutableInteractionSource() }
            val shape = RoundedCornerShape(16.dp)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .expressivePressScale(interaction, pressedScale = 0.94f)
                    .clip(shape)
                    .background(if (isSelected) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f) else ext.paper)
                    .border(
                        width = if (isSelected) 2.dp else 1.dp,
                        color = if (isSelected) MaterialTheme.colorScheme.primary else ext.line,
                        shape = shape,
                    )
                    .semantics { this.selected = isSelected }
                    .clickable(
                        interactionSource = interaction,
                        indication = LocalIndication.current,
                        onClick = { onSelect(preset) },
                    )
                    .padding(vertical = 10.dp, horizontal = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                val dotSize by animateDpAsState(
                    targetValue = if (isSelected) 19.dp else 14.dp,
                    animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                    label = "paletteDotSize",
                )
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .background(colors.first)
                        .border(1.dp, ext.line, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(dotSize)
                            .clip(CircleShape)
                            .background(colors.second),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isSelected) {
                            Icon(
                                Icons.Outlined.Check,
                                contentDescription = null,
                                tint = if (isDark) Color(0xFF101318) else Color.White,
                                modifier = Modifier.size(12.dp),
                            )
                        }
                    }
                }
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelMedium.copy(
                        fontSize = 11.sp,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun ActionListRow(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = Modifier.fillMaxWidth().background(ext.tile).clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(38.dp)
                .clip(CircleShape)
                .background(MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center,
        ) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimaryContainer, modifier = Modifier.size(20.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
            Text(subtitle, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
        }
        Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = ext.textFaint, modifier = Modifier.size(20.dp))
    }
}

@Composable
private fun SettingsToggleRow(title: String, subtitle: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = Modifier.fillMaxWidth().background(ext.tile).clickable { onCheckedChange(!checked) }.padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
            Text(subtitle, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
