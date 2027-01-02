package md.tolaria.android.ui.drawer

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.model.AllNotesFileVisibility
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.VaultSyncState
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.SyncStatusIconButton
import md.tolaria.android.ui.components.VaultAvatarBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaIcons

/**
 * Pixel-perfect Navigation Drawer (compact phone `drawer.png`) & Permanent Tablet Sidebar (`top-tab.png`):
 * - Brand TolariaDrop + Tolaria wordmark + Command Palette + Sidebar collapse / Sync
 * - Vault Switcher card
 * - Full-width pill "New note" button on tablet (tap = new note, long-press = templates)
 * - Inbox, All Notes, Favorites, Archive, Recently deleted, Files
 * - Collapsible Views (Shared with me, Checklists, saved views), Folders, Types (+ Manage types)
 * - Footer Settings + Sync button
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun NavigationDrawerContent(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    isModalDrawer: Boolean,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val haptics = LocalHapticFeedback.current
    val snapshot = state.snapshot
    val notes = snapshot?.notes.orEmpty()
    val activeVault = state.catalog.activeSummary()
    val vaultIndex = state.catalog.allEntries().indexOfFirst { it.isActive }.coerceAtLeast(0)
    val scrollState = rememberScrollState()

    val surfaceBg = if (isModalDrawer) ext.panel else ext.paper

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(surfaceBg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        // Top Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isModalDrawer) {
                IconButton(onClick = { viewModel.setDrawerOpen(false) }, modifier = Modifier.size(44.dp)) {
                    Icon(
                        imageVector = PhosphorIcons.Menu,
                        contentDescription = "Close navigation",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
                Spacer(Modifier.width(4.dp))
                Text(
                    text = "Tolaria",
                    fontFamily = InterTightFontFamily,
                    fontWeight = FontWeight.Bold,
                    fontSize = 22.sp,
                    color = ext.textHeading,
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = {
                        viewModel.setDrawerOpen(false)
                        viewModel.pushOverlay(ActiveOverlay.CommandPalette)
                    },
                    modifier = Modifier.size(44.dp),
                ) {
                    Icon(
                        imageVector = PhosphorIcons.Command,
                        contentDescription = "Command palette",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
                SyncStatusIconButton(
                    isGit = activeVault?.isGit == true,
                    isSyncing = state.isSyncing,
                    record = state.syncRecord,
                    onClick = {
                        viewModel.setDrawerOpen(false)
                        viewModel.pushOverlay(ActiveOverlay.SyncStatus)
                    },
                )
            } else {
                Spacer(Modifier.width(8.dp))
                Icon(
                    imageVector = PhosphorIcons.TolariaDrop,
                    contentDescription = "Tolaria",
                    tint = Color.Unspecified,
                    modifier = Modifier.size(width = 18.dp, height = 24.dp),
                )
                Spacer(Modifier.width(9.dp))
                Text(
                    text = "Tolaria",
                    fontFamily = InterTightFontFamily,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 22.sp,
                    color = ext.textHeading,
                    modifier = Modifier.weight(1f),
                )
                IconButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.CommandPalette) },
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(
                        imageVector = PhosphorIcons.Command,
                        contentDescription = "Command palette",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(19.dp),
                    )
                }
                IconButton(
                    onClick = { viewModel.setTabletPaneMode(TabletPaneMode.LIST_AND_EDITOR) },
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(
                        imageVector = PhosphorIcons.Sidebar,
                        contentDescription = "Collapse sidebar",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
        }

        // Current Vault Switcher Card
        val vaultCardInteraction = remember { MutableInteractionSource() }
        val vaultCardRadius = if (isModalDrawer) 20.dp else 16.dp
        val vaultCardBg = if (isModalDrawer) ext.well else ext.tile

        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 4.dp, bottom = 10.dp)
                .expressivePressScale(vaultCardInteraction, pressedScale = 0.98f)
                .clip(RoundedCornerShape(vaultCardRadius))
                .clickable(
                    interactionSource = vaultCardInteraction,
                    indication = LocalIndication.current,
                    onClick = {
                        viewModel.setDrawerOpen(false)
                        viewModel.pushOverlay(ActiveOverlay.VaultSwitcher)
                    },
                ),
            shape = RoundedCornerShape(vaultCardRadius),
            color = vaultCardBg,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                VaultAvatarBadge(
                    vaultName = activeVault?.label ?: "Tolaria",
                    index = vaultIndex,
                    size = 33.dp,
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = activeVault?.label ?: "No vault selected",
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp),
                        color = ext.textHeading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val syncCaption = when {
                        activeVault == null -> "Tap to add a vault"
                        !activeVault.isGit -> "On this device · Saved"
                        state.isSyncing -> "Syncing…"
                        state.syncRecord.status == VaultSyncState.DIVERGED -> "Conflict needs review"
                        state.syncRecord.status == VaultSyncState.FAILED -> "Sync failed"
                        state.syncRecord.pendingPaths.isNotEmpty() -> "${state.syncRecord.pendingPaths.size} pending"
                        else -> "GitHub · Up to date"
                    }
                    Text(
                        text = syncCaption,
                        style = MaterialTheme.typography.labelMedium,
                        color = ext.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Icon(
                    imageVector = PhosphorIcons.CaretDown,
                    contentDescription = "Switch vault",
                    tint = ext.textSecondary,
                    modifier = Modifier.size(16.dp),
                )
            }
        }

        // Permanent Tablet Sidebar Pill Compose Button (tap = new note, long-press = templates)
        if (!isModalDrawer) {
            val newNoteInteraction = remember { MutableInteractionSource() }
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp)
                    .height(48.dp)
                    .expressivePressScale(newNoteInteraction, pressedScale = 0.96f)
                    .clip(RoundedCornerShape(30.dp))
                    .combinedClickable(
                        interactionSource = newNoteInteraction,
                        indication = LocalIndication.current,
                        onClick = { viewModel.createNewNote() },
                        onLongClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            viewModel.pushOverlay(ActiveOverlay.CreateFromTemplate)
                        },
                    ),
                shape = RoundedCornerShape(30.dp),
                color = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        imageVector = PhosphorIcons.NotePencil,
                        contentDescription = null,
                        modifier = Modifier.size(19.dp),
                    )
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "New note",
                        style = MaterialTheme.typography.labelLarge.copy(
                            fontSize = 15.sp,
                            fontWeight = FontWeight.SemiBold,
                        ),
                    )
                }
            }
        }

        // Scrollable Destinations
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(scrollState)
                .padding(bottom = 8.dp),
        ) {
            val inboxCount = remember(notes) { notes.count(NoteLibraryEngine::isInboxNote) }
            val allCount = remember(notes, snapshot?.vaultConfig) {
                val vis = snapshot?.vaultConfig?.resolvedFileVisibility() ?: AllNotesFileVisibility()
                notes.count { NoteLibraryEngine.isAllNotesEntry(it, vis) }
            }
            val favorites = remember(notes) { NoteLibraryEngine.orderedFavorites(notes) }
            val archiveCount = remember(notes) { notes.count { it.isMarkdown && it.archived } }
            val trashCount = state.trashedNotes.size

            DrawerDestinationRow(
                label = "Inbox",
                icon = PhosphorIcons.Tray,
                iconTint = MaterialTheme.colorScheme.primary,
                count = inboxCount,
                active = state.activeScope == CollectionScope.Inbox,
                compactText = !isModalDrawer,
                onClick = { viewModel.selectScope(CollectionScope.Inbox) },
            )
            DrawerDestinationRow(
                label = "All Notes",
                icon = PhosphorIcons.Stack,
                iconTint = ext.toneInk(Tone.GREEN),
                count = allCount,
                active = state.activeScope == CollectionScope.AllNotes,
                compactText = !isModalDrawer,
                onClick = { viewModel.selectScope(CollectionScope.AllNotes) },
            )
            DrawerDestinationRow(
                label = "Favorites",
                icon = PhosphorIcons.StarFilled,
                iconTint = ext.gold,
                count = favorites.size,
                active = state.activeScope == CollectionScope.Favorites,
                compactText = !isModalDrawer,
                onClick = { viewModel.selectScope(CollectionScope.Favorites) },
            )
            DrawerDestinationRow(
                label = "Archive",
                icon = PhosphorIcons.Archive,
                iconTint = ext.textSecondary,
                count = archiveCount,
                active = state.activeScope == CollectionScope.Archive,
                compactText = !isModalDrawer,
                onClick = { viewModel.selectScope(CollectionScope.Archive) },
            )
            DrawerDestinationRow(
                label = "Recently deleted",
                icon = PhosphorIcons.Trash,
                iconTint = ext.textSecondary,
                count = trashCount,
                active = state.activeScope == CollectionScope.Trash,
                compactText = !isModalDrawer,
                onClick = { viewModel.selectScope(CollectionScope.Trash) },
            )
            DrawerDestinationRow(
                label = "Files",
                icon = PhosphorIcons.Folder,
                iconTint = ext.textSecondary,
                count = null,
                active = false,
                compactText = !isModalDrawer,
                onClick = {
                    viewModel.setDrawerOpen(false)
                    viewModel.pushOverlay(ActiveOverlay.FilesBrowser)
                },
            )

            // Views section (Shared with me, Checklists, saved views)
            val viewsCollapsed = "views" in state.collapsedDrawerSections
            CollapsibleDrawerHeader(
                title = "Views",
                collapsed = viewsCollapsed,
                onToggle = { viewModel.toggleDrawerSectionCollapse("views") },
            )
            AnimatedVisibility(
                visible = !viewsCollapsed,
                enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
                exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
            ) {
                Column {
                    DrawerDestinationRow(
                        label = "Shared with me",
                        icon = PhosphorIcons.Users,
                        iconTint = ext.toneInk(Tone.GREEN),
                        count = null,
                        active = false,
                        compactText = !isModalDrawer,
                        onClick = {
                            viewModel.setDrawerOpen(false)
                            viewModel.pushOverlay(ActiveOverlay.SharedWithMe)
                        },
                    )
                    DrawerDestinationRow(
                        label = "Checklists",
                        icon = PhosphorIcons.ListChecks,
                        iconTint = MaterialTheme.colorScheme.primary,
                        count = null,
                        active = false,
                        compactText = !isModalDrawer,
                        onClick = {
                            viewModel.setDrawerOpen(false)
                            viewModel.pushOverlay(ActiveOverlay.Checklists)
                        },
                    )
                    val views = snapshot?.views.orEmpty()
                    views.forEachIndexed { idx, view ->
                        val scope = CollectionScope.SavedViewScope(view.id, view.definition.name)
                        val count = remember(notes, view) { SavedViewsEngine.evaluate(view, notes).size }
                        DrawerMenuDestinationRow(
                            label = view.definition.name,
                            icon = TolariaIcons.forIconOrType(view.definition.icon, null),
                            iconTint = ext.toneInk(Tone.fromString(view.definition.color)),
                            count = count,
                            active = state.activeScope == scope,
                            compactText = !isModalDrawer,
                            onClick = { viewModel.selectScope(scope) },
                            menuItems = buildList {
                                add("Edit view" to { viewModel.pushOverlay(ActiveOverlay.ViewEditor(view.id)) })
                                if (idx > 0) add("Move up" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveView(view.id, MoveDirection.UP)) })
                                if (idx < views.lastIndex) add("Move down" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveView(view.id, MoveDirection.DOWN)) })
                                add("Delete view" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteView(view.id), "Deleted view") })
                            },
                        )
                    }
                }
            }

            // Folders section
            val foldersCollapsed = "folders" in state.collapsedDrawerSections
            CollapsibleDrawerHeader(
                title = "Folders",
                collapsed = foldersCollapsed,
                onToggle = { viewModel.toggleDrawerSectionCollapse("folders") },
            )
            AnimatedVisibility(
                visible = !foldersCollapsed,
                enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
                exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
            ) {
                Column {
                    val folders = snapshot?.folderPaths.orEmpty()
                    if (folders.isEmpty()) {
                        Text(
                            text = "No folders yet",
                            style = MaterialTheme.typography.bodyMedium,
                            color = ext.textFaint,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                        )
                    } else {
                        folders.forEach { folder ->
                            val depth = folder.count { it == '/' }
                            val leaf = folder.substringAfterLast('/')
                            val scope = CollectionScope.FolderScope(folder)
                            val count = remember(notes, folder) {
                                notes.count { !it.archived && (it.folderPath == folder || it.folderPath.startsWith("$folder/")) }
                            }
                            DrawerMenuDestinationRow(
                                label = leaf,
                                icon = PhosphorIcons.Folder,
                                iconTint = ext.textSecondary,
                                count = count,
                                active = state.activeScope == scope,
                                compactText = !isModalDrawer,
                                indentDp = depth * 14,
                                onClick = { viewModel.selectScope(scope) },
                                menuItems = listOf(
                                    "New note in folder" to {
                                        viewModel.setDrawerOpen(false)
                                        viewModel.createNewNote(explicitDefaults = CreateNoteDefaults(folderPath = folder))
                                    },
                                    "New subfolder" to { viewModel.pushOverlay(ActiveOverlay.FolderCreate(folder)) },
                                    "Rename folder" to { viewModel.pushOverlay(ActiveOverlay.FolderRename(folder)) },
                                    "Delete folder" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteFolder(folder), "Deleted folder $leaf") },
                                ),
                            )
                        }
                    }
                }
            }

            // Types section (+ Manage types)
            val typesCollapsed = "types" in state.collapsedDrawerSections
            val allTypes = remember(snapshot?.typeDefinitions) {
                snapshot?.typeDefinitions?.values.orEmpty()
                    .sortedWith(compareBy<TypeDefinition>({ it.order == null }, { it.order ?: Int.MAX_VALUE }, { it.name.lowercase() }))
            }
            val visibleTypes = if (state.showHiddenTypes) allTypes else allTypes.filter { it.visible }

            CollapsibleDrawerHeader(
                title = "Types",
                collapsed = typesCollapsed,
                onToggle = { viewModel.toggleDrawerSectionCollapse("types") },
            )
            AnimatedVisibility(
                visible = !typesCollapsed,
                enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
                exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
            ) {
                Column {
                    visibleTypes.forEachIndexed { idx, typeDef ->
                        val label = NoteLibraryEngine.pluralizeTypeLabel(typeDef.name, typeDef.label)
                        val scope = CollectionScope.TypeScope(typeDef.name, label)
                        val count = remember(notes, typeDef.name) {
                            notes.count { it.isMarkdown && !it.archived && NoteLibraryEngine.canonicalTypeMatches(it.type, typeDef.name) }
                        }
                        DrawerMenuDestinationRow(
                            label = label,
                            icon = TolariaIcons.forIconOrType(typeDef.icon, typeDef.name),
                            iconTint = ext.toneInk(typeDef.tone ?: Tone.BLUE),
                            count = count,
                            active = state.activeScope == scope,
                            compactText = !isModalDrawer,
                            onClick = { viewModel.selectScope(scope) },
                            menuItems = buildList {
                                add("Edit Type" to { viewModel.pushOverlay(ActiveOverlay.TypeEditor(typeDef.name)) })
                                if (idx > 0) add("Move up" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveTypeSection(typeDef.name, MoveDirection.UP)) })
                                if (idx < visibleTypes.lastIndex) add("Move down" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveTypeSection(typeDef.name, MoveDirection.DOWN)) })
                                add((if (typeDef.visible) "Hide Type" else "Show Type") to {
                                    viewModel.applyWorkspaceEdit(
                                        WorkspaceEdit.UpdateTypeDefinition(typeDef.name, TypeDefinitionPatch(visible = !typeDef.visible)),
                                    )
                                })
                                add("Remove Type" to { viewModel.pushOverlay(ActiveOverlay.RemoveTypeConfirm(typeDef.name)) })
                            },
                        )
                    }
                    DrawerDestinationRow(
                        label = "Manage types",
                        icon = PhosphorIcons.SlidersHorizontal,
                        iconTint = ext.textSecondary,
                        count = null,
                        active = false,
                        compactText = !isModalDrawer,
                        onClick = {
                            viewModel.setDrawerOpen(false)
                            viewModel.pushOverlay(ActiveOverlay.ManageTypes)
                        },
                    )
                }
            }
        }

        // Footer
        HorizontalDivider(color = ext.line, modifier = Modifier.padding(vertical = 4.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(modifier = Modifier.weight(1f)) {
                DrawerDestinationRow(
                    label = "Settings",
                    icon = PhosphorIcons.Gear,
                    iconTint = ext.textSecondary,
                    count = null,
                    active = false,
                    compactText = !isModalDrawer,
                    onClick = {
                        viewModel.setDrawerOpen(false)
                        viewModel.pushOverlay(ActiveOverlay.Settings)
                    },
                )
            }
            if (!isModalDrawer) {
                SyncStatusIconButton(
                    isGit = activeVault?.isGit == true,
                    isSyncing = state.isSyncing,
                    record = state.syncRecord,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.SyncStatus) },
                )
            }
        }
    }
}

@Composable
private fun CollapsibleDrawerHeader(
    title: String,
    collapsed: Boolean,
    onToggle: () -> Unit,
    trailingAction: (@Composable () -> Unit)? = null,
) {
    val ext = LocalTolariaColors.current
    val rotation by animateFloatAsState(
        targetValue = if (collapsed) -90f else 0f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 450f),
        label = "drawerChevronRotation",
    )
    Column {
        HorizontalDivider(color = ext.line, modifier = Modifier.padding(top = 6.dp, bottom = 2.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onToggle)
                .semantics { heading() }
                .padding(start = 12.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = title,
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold),
                color = ext.textSecondary,
                modifier = Modifier.weight(1f),
            )
            trailingAction?.invoke()
            Box(
                modifier = Modifier.size(32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = PhosphorIcons.CaretDown,
                    contentDescription = if (collapsed) "Expand $title" else "Collapse $title",
                    tint = ext.textSecondary,
                    modifier = Modifier.size(15.dp).rotate(rotation),
                )
            }
        }
    }
}

@Composable
private fun DrawerDestinationRow(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    count: Int?,
    active: Boolean,
    compactText: Boolean = false,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val bg = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val fg = if (active) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading
    val resolvedIconTint = if (active) MaterialTheme.colorScheme.primary else iconTint

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(46.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(bg)
            .semantics { selected = active }
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, contentDescription = null, tint = resolvedIconTint, modifier = Modifier.size(20.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge.copy(
                fontSize = if (compactText) 14.sp else 15.sp,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (count != null) {
            Text(
                text = count.toString(),
                style = MaterialTheme.typography.labelMedium.copy(
                    fontSize = 13.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                ),
                color = if (active) fg else ext.textSecondary,
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DrawerMenuDestinationRow(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    count: Int,
    active: Boolean,
    compactText: Boolean = false,
    indentDp: Int = 0,
    onClick: () -> Unit,
    menuItems: List<Pair<String, () -> Unit>>,
) {
    val ext = LocalTolariaColors.current
    var menuOpen by remember { mutableStateOf(false) }
    val bg = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val fg = if (active) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading

    Box(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(46.dp)
                .padding(start = indentDp.dp)
                .clip(RoundedCornerShape(24.dp))
                .background(bg)
                .semantics { selected = active }
                .combinedClickable(
                    onClick = onClick,
                    onLongClick = { if (menuItems.isNotEmpty()) menuOpen = true },
                )
                .padding(horizontal = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, contentDescription = null, tint = if (active) MaterialTheme.colorScheme.primary else iconTint, modifier = Modifier.size(19.dp))
            Spacer(Modifier.width(12.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.bodyLarge.copy(
                    fontSize = if (compactText) 14.sp else 15.sp,
                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                ),
                color = fg,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = count.toString(),
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 13.sp),
                color = if (active) fg else ext.textSecondary,
            )
        }
        if (menuItems.isNotEmpty()) {
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                menuItems.forEach { (title, action) ->
                    DropdownMenuItem(text = { Text(title) }, onClick = { menuOpen = false; action() })
                }
            }
        }
    }
}
