package md.tolaria.android.ui.drawer

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Terminal
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.VaultSyncState
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.SyncStatusIconButton
import md.tolaria.android.ui.components.VaultAvatarBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.TolariaIcons

/**
 * Tolaria Navigation Drawer / Permanent Tablet Sidebar matching `.a-drawer` in the prototype
 * plus all RN sidebar sections (Primary, Favorites, Views, Types, Nested Folders, Command Palette, Settings)
 * (L17–L21, L43, L48, L53).
 */
@Composable
fun NavigationDrawerContent(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    isModalDrawer: Boolean,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot
    val notes = snapshot?.notes.orEmpty()
    val activeVault = state.catalog.activeSummary()
    val vaultIndex = state.catalog.allEntries().indexOfFirst { it.isActive }.coerceAtLeast(0)
    val scrollState = rememberScrollState()

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(ext.panel)
            .statusBarsPadding()
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        // Drawer Top Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isModalDrawer) {
                IconButton(onClick = { viewModel.setDrawerOpen(false) }, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.Outlined.Menu, contentDescription = "Close navigation")
                }
            } else {
                Spacer(Modifier.width(8.dp))
            }
            Text(
                text = "Tolaria",
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                color = ext.textHeading,
                modifier = Modifier.weight(1f),
            )
            IconButton(
                onClick = { viewModel.pushOverlay(ActiveOverlay.CommandPalette) },
                modifier = Modifier.size(44.dp),
            ) {
                Icon(Icons.Outlined.Terminal, contentDescription = "Command palette", tint = ext.textSecondary)
            }
            SyncStatusIconButton(
                isGit = activeVault?.isGit == true,
                isSyncing = state.isSyncing,
                record = state.syncRecord,
                onClick = { viewModel.pushOverlay(ActiveOverlay.SyncStatus) },
            )
        }

        // Current Vault Switcher Card (`.a-current`)
        val vaultCardInteraction = remember { MutableInteractionSource() }
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 6.dp)
                .expressivePressScale(vaultCardInteraction, pressedScale = 0.98f)
                .clip(RoundedCornerShape(20.dp))
                .clickable(
                    interactionSource = vaultCardInteraction,
                    indication = androidx.compose.foundation.LocalIndication.current,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.VaultSwitcher) },
                ),
            shape = RoundedCornerShape(20.dp),
            color = ext.well,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                VaultAvatarBadge(vaultName = activeVault?.label ?: "Tolaria", index = vaultIndex)
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = activeVault?.label ?: "No vault selected",
                        style = MaterialTheme.typography.titleMedium,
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
                Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = "Switch vault", tint = ext.textSecondary)
            }
        }

        // Tablet Adaptive Compose Action in Sidebar Rail (keeps middle Note List unobstructed)
        if (!isModalDrawer) {
            val newNoteInteraction = remember { MutableInteractionSource() }
            Button(
                onClick = { viewModel.createNewNote() },
                interactionSource = newNoteInteraction,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp, bottom = 8.dp)
                    .height(48.dp)
                    .expressivePressScale(newNoteInteraction, pressedScale = 0.96f),
                shape = RoundedCornerShape(18.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            ) {
                Icon(Icons.Outlined.Edit, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("New note", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold))
            }
        }

        // Scrollable Destinations
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(scrollState)
                .padding(vertical = 4.dp),
        ) {
            val inboxCount = remember(notes) { notes.count(NoteLibraryEngine::isInboxNote) }
            val allCount = remember(notes, snapshot?.vaultConfig) {
                val vis = snapshot?.vaultConfig?.resolvedFileVisibility()
                    ?: md.tolaria.android.model.AllNotesFileVisibility()
                notes.count { NoteLibraryEngine.isAllNotesEntry(it, vis) }
            }
            val favorites = remember(notes) { NoteLibraryEngine.orderedFavorites(notes) }
            val archiveCount = remember(notes) { notes.count { it.isMarkdown && it.archived } }

            DrawerDestinationRow(
                label = "Inbox",
                icon = Icons.Outlined.Inbox,
                count = inboxCount,
                active = state.activeScope == CollectionScope.Inbox,
                onClick = { viewModel.selectScope(CollectionScope.Inbox) },
            )
            DrawerDestinationRow(
                label = "All Notes",
                icon = Icons.Outlined.Layers,
                count = allCount,
                active = state.activeScope == CollectionScope.AllNotes,
                onClick = { viewModel.selectScope(CollectionScope.AllNotes) },
            )
            DrawerDestinationRow(
                label = "Favorites",
                icon = Icons.Outlined.StarOutline,
                count = favorites.size,
                active = state.activeScope == CollectionScope.Favorites,
                onClick = { viewModel.selectScope(CollectionScope.Favorites) },
            )
            DrawerDestinationRow(
                label = "Archive",
                icon = Icons.Outlined.Archive,
                count = archiveCount,
                active = state.activeScope == CollectionScope.Archive,
                onClick = { viewModel.selectScope(CollectionScope.Archive) },
            )

            // Pinned Favorites quick links (L21)
            if (favorites.isNotEmpty()) {
                val collapsed = "favorites" in state.collapsedDrawerSections
                CollapsibleDrawerHeader(
                    title = "Pinned Favorites",
                    collapsed = collapsed,
                    onToggle = { viewModel.toggleDrawerSectionCollapse("favorites") },
                )
                AnimatedVisibility(
                    visible = !collapsed,
                    enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
                    exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                ) {
                    Column {
                        favorites.forEachIndexed { idx, fav ->
                            DrawerFavoriteItemRow(
                                title = fav.title,
                                typeName = fav.type,
                                tone = fav.typeTone,
                                canMoveUp = idx > 0,
                                canMoveDown = idx < favorites.lastIndex,
                                onClick = {
                                    viewModel.setDrawerOpen(false)
                                    viewModel.openNote(fav.id)
                                },
                                onNeighborhood = { viewModel.selectScope(CollectionScope.NeighborhoodScope(fav.id)) },
                                onMoveUp = { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveFavorite(fav.id, MoveDirection.UP)) },
                                onMoveDown = { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveFavorite(fav.id, MoveDirection.DOWN)) },
                                onUnstar = { viewModel.applyWorkspaceEdit(WorkspaceEdit.ToggleFavorite(fav.id), "Removed from Favorites") },
                            )
                        }
                    }
                }
            }

            // Saved Views (always available even when empty — L17, L43)
            val viewsCollapsed = "views" in state.collapsedDrawerSections
            CollapsibleDrawerHeader(
                title = "Views",
                collapsed = viewsCollapsed,
                onToggle = { viewModel.toggleDrawerSectionCollapse("views") },
                trailingAction = {
                    IconButton(onClick = { viewModel.pushOverlay(ActiveOverlay.ViewEditor(null)) }, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.Outlined.Add, contentDescription = "New view", modifier = Modifier.size(18.dp), tint = ext.textSecondary)
                    }
                },
            )
            AnimatedVisibility(
                visible = !viewsCollapsed,
                enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
                exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
            ) {
                Column {
                    val views = snapshot?.views.orEmpty()
                    if (views.isEmpty()) {
                        Text(
                            text = "No saved views yet",
                            style = MaterialTheme.typography.bodyMedium,
                            color = ext.textFaint,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                        )
                    } else {
                        views.forEachIndexed { idx, view ->
                            val scope = CollectionScope.SavedViewScope(view.id, view.definition.name)
                            val count = remember(notes, view) { md.tolaria.android.core.library.SavedViewsEngine.evaluate(view, notes).size }
                            DrawerMenuDestinationRow(
                                label = view.definition.name,
                                icon = TolariaIcons.forIconOrType(view.definition.icon, null),
                                iconTint = ext.toneInk(Tone.fromString(view.definition.color)),
                                count = count,
                                active = state.activeScope == scope,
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
            }

            // Types (L48–L50)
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
                trailingAction = {
                    Row {
                        IconButton(onClick = { viewModel.toggleShowHiddenTypes() }, modifier = Modifier.size(36.dp)) {
                            Icon(
                                if (state.showHiddenTypes) Icons.Outlined.Visibility else Icons.Outlined.VisibilityOff,
                                contentDescription = if (state.showHiddenTypes) "Hide hidden types" else "Show hidden types",
                                modifier = Modifier.size(17.dp),
                                tint = ext.textSecondary,
                            )
                        }
                        IconButton(onClick = { viewModel.pushOverlay(ActiveOverlay.TypeEditor(null)) }, modifier = Modifier.size(36.dp)) {
                            Icon(Icons.Outlined.Add, contentDescription = "New type", modifier = Modifier.size(18.dp), tint = ext.textSecondary)
                        }
                    }
                },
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
                            onClick = { viewModel.selectScope(scope) },
                            menuItems = buildList {
                                add("Edit Type" to { viewModel.pushOverlay(ActiveOverlay.TypeEditor(typeDef.name)) })
                                if (idx > 0) add("Move up" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveTypeSection(typeDef.name, MoveDirection.UP)) })
                                if (idx < visibleTypes.lastIndex) add("Move down" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveTypeSection(typeDef.name, MoveDirection.DOWN)) })
                                add((if (typeDef.visible) "Hide Type" else "Show Type") to {
                                    viewModel.applyWorkspaceEdit(
                                        WorkspaceEdit.UpdateTypeDefinition(typeDef.name, md.tolaria.android.model.TypeDefinitionPatch(visible = !typeDef.visible)),
                                    )
                                })
                                add("Delete Type" to { viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteTypeDefinition(typeDef.name), "Deleted Type ${typeDef.name}") })
                            },
                        )
                    }
                }
            }

            // Nested Folders (L20, L40)
            val foldersCollapsed = "folders" in state.collapsedDrawerSections
            CollapsibleDrawerHeader(
                title = "Folders",
                collapsed = foldersCollapsed,
                onToggle = { viewModel.toggleDrawerSectionCollapse("folders") },
                trailingAction = {
                    IconButton(onClick = { viewModel.pushOverlay(ActiveOverlay.FolderCreate(null)) }, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.Outlined.Add, contentDescription = "New folder", modifier = Modifier.size(18.dp), tint = ext.textSecondary)
                    }
                },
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
                                icon = Icons.Outlined.Folder,
                                iconTint = ext.textSecondary,
                                count = count,
                                active = state.activeScope == scope,
                                indentDp = depth * 16,
                                onClick = { viewModel.selectScope(scope) },
                                menuItems = listOf(
                                    "New note in folder" to {
                                        viewModel.setDrawerOpen(false)
                                        viewModel.createNewNote(explicitDefaults = md.tolaria.android.model.CreateNoteDefaults(folderPath = folder))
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
        }

        HorizontalDivider(color = ext.line, modifier = Modifier.padding(vertical = 4.dp))
        DrawerDestinationRow(
            label = "Settings",
            icon = Icons.Outlined.Settings,
            count = null,
            active = false,
            onClick = { viewModel.pushOverlay(ActiveOverlay.Settings) },
        )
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
        HorizontalDivider(color = ext.line, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onToggle)
                .semantics { heading() }
                .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                Icons.Outlined.ExpandMore,
                contentDescription = if (collapsed) "Expand $title" else "Collapse $title",
                tint = ext.textSecondary,
                modifier = Modifier.size(18.dp).rotate(rotation),
            )
            Spacer(Modifier.width(6.dp))
            Text(
                text = title,
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                color = ext.textSecondary,
                modifier = Modifier.weight(1f),
            )
            trailingAction?.invoke()
        }
    }
}

@Composable
private fun DrawerDestinationRow(
    label: String,
    icon: ImageVector,
    count: Int?,
    active: Boolean,
    iconTint: Color? = null,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val bg = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val fg = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface
    val resolvedIconTint = if (active) fg else (iconTint ?: ext.textSecondary)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(bg)
            .semantics { selected = active }
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(icon, contentDescription = null, tint = resolvedIconTint, modifier = Modifier.size(21.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge.copy(
                fontSize = 15.sp,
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
                style = MaterialTheme.typography.labelLarge,
                color = if (active) fg else ext.textSecondary,
            )
        }
    }
}

@Composable
private fun DrawerMenuDestinationRow(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    count: Int,
    active: Boolean,
    indentDp: Int = 0,
    onClick: () -> Unit,
    menuItems: List<Pair<String, () -> Unit>>,
) {
    val ext = LocalTolariaColors.current
    var menuOpen by remember { mutableStateOf(false) }
    val bg = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val fg = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(48.dp)
            .padding(start = indentDp.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(bg)
            .semantics { selected = active }
            .clickable(onClick = onClick)
            .padding(start = 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, contentDescription = null, tint = if (active) fg else iconTint, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge.copy(
                fontSize = 15.sp,
                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
            ),
            color = fg,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Text(text = count.toString(), style = MaterialTheme.typography.labelLarge, color = if (active) fg else ext.textSecondary)
        IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(36.dp)) {
            Icon(Icons.Outlined.MoreVert, contentDescription = "Options for $label", tint = ext.textFaint, modifier = Modifier.size(18.dp))
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                menuItems.forEach { (title, action) ->
                    DropdownMenuItem(text = { Text(title) }, onClick = { menuOpen = false; action() })
                }
            }
        }
    }
}

@Composable
private fun DrawerFavoriteItemRow(
    title: String,
    typeName: String,
    tone: Tone,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    onClick: () -> Unit,
    onNeighborhood: () -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onUnstar: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    var menuOpen by remember { mutableStateOf(false) }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(44.dp)
            .clip(RoundedCornerShape(22.dp))
            .clickable(onClick = onClick)
            .padding(start = 16.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(TolariaIcons.forIconOrType(null, typeName), contentDescription = null, tint = ext.toneInk(tone), modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(title, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(36.dp)) {
            Icon(Icons.Outlined.MoreVert, contentDescription = "Favorite options", tint = ext.textFaint, modifier = Modifier.size(16.dp))
            DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                DropdownMenuItem(text = { Text("Open Neighborhood") }, onClick = { menuOpen = false; onNeighborhood() })
                if (canMoveUp) DropdownMenuItem(text = { Text("Move up") }, onClick = { menuOpen = false; onMoveUp() })
                if (canMoveDown) DropdownMenuItem(text = { Text("Move down") }, onClick = { menuOpen = false; onMoveDown() })
                DropdownMenuItem(text = { Text("Remove from Favorites") }, onClick = { menuOpen = false; onUnstar() })
            }
        }
    }
}
