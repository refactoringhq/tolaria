package md.tolaria.android.ui.list

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Sort
import androidx.compose.material.icons.automirrored.outlined.ViewList
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.ViewColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.KanbanColumn
import md.tolaria.android.core.library.KanbanEngine
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.library.ScopeArchiveFilter
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Note
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.model.WorkspaceSnapshot
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.AnimatedCountBadge
import md.tolaria.android.ui.components.ContextualBulkActionBar
import md.tolaria.android.ui.components.DockedSearchAppBar
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.NoteChipPill
import md.tolaria.android.ui.components.NoteRowCard
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.components.TolariaSegmentedSelector
import md.tolaria.android.ui.components.TypeGlyphBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.components.tolariaFilterChipColors
import md.tolaria.android.ui.theme.LocalTolariaColors
import java.io.File
import java.util.Calendar

private data class DayGroup(
    val label: String,
    val notes: List<Note>,
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NoteListPane(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    showDrawerButton: Boolean,
    isTabletWidth: Boolean,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot
    val notes = snapshot?.notes.orEmpty()
    val activeVault = state.catalog.activeSummary()
    val vaultIndex = state.catalog.allEntries().indexOfFirst { it.isActive }.coerceAtLeast(0)
    val vaultRoot = remember(activeVault?.id) { viewModel.vaultRootForCurrent() }
    val pendingPaths = state.syncRecord.pendingPaths

    val savedView = remember(state.activeScope, snapshot?.views) {
        val svScope = state.activeScope as? CollectionScope.SavedViewScope
        svScope?.let { s -> snapshot?.views?.firstOrNull { it.id == s.viewId } }
    }
    val kanbanPresentation = remember(snapshot, state.activeScope) {
        snapshot?.let { KanbanEngine.presentationForScope(it, state.activeScope) }
    }
    val isKanbanCapable = state.activeScope is CollectionScope.TypeScope || savedView != null || kanbanPresentation != null
    val isKanbanActive = isKanbanCapable && (state.forceKanban ?: (kanbanPresentation != null))

    val displayFields = remember(state.activeScope, snapshot?.vaultConfig, snapshot?.typeDefinitions) {
        resolveDisplayFieldsForScope(state.activeScope, snapshot)
    }
    val displayModes = remember(snapshot?.vaultConfig) {
        snapshot?.vaultConfig?.resolvedDisplayModes().orEmpty()
    }

    val filteredNotes = remember(
        snapshot,
        notes,
        state.activeScope,
        state.scopeArchiveFilter,
        state.sortSpec,
        state.isSearching,
        state.searchAllVault,
        state.searchQuery,
        state.searchFilterChips,
        displayFields,
        displayModes,
    ) {
        if (snapshot == null) return@remember emptyList<Note>()
        val base = NoteLibraryEngine.notesForScope(snapshot, state.activeScope, state.scopeArchiveFilter)
        if (state.isSearching) {
            val pool = if (state.searchAllVault) notes.filter { it.isMarkdown } else base
            val chipFiltered = applySearchFilterChips(pool, state.searchFilterChips)
            if (state.searchQuery.isBlank()) {
                SavedViewsEngine.sortNotes(chipFiltered, state.sortSpec)
            } else if (state.searchAllVault) {
                NoteLibraryEngine.quickOpen(chipFiltered, state.searchQuery, maxResults = 32)
            } else {
                chipFiltered.filter {
                    NoteLibraryEngine.matchesScopedFilter(it, state.searchQuery, displayFields, snapshot.typeDefinitions, displayModes)
                }
            }
        } else if (state.activeScope == CollectionScope.Favorites) {
            base
        } else {
            SavedViewsEngine.sortNotes(base, state.sortSpec)
        }
    }

    val listState = rememberLazyListState()
    LaunchedEffect(state.activeScope, state.isSearching) {
        listState.scrollToItem(0)
    }
    val fabExpanded by remember {
        derivedStateOf { listState.firstVisibleItemIndex == 0 && listState.firstVisibleItemScrollOffset < 80 }
    }
    val listScrolled by remember {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 8 }
    }

    val scopeHeadline = when (val sc = state.activeScope) {
        is CollectionScope.NeighborhoodScope -> snapshot?.noteById(sc.sourceNoteId)?.title ?: "Neighborhood"
        else -> sc.displayTitle
    }

    Scaffold(
        modifier = modifier
            .fillMaxSize()
            .background(ext.paper),
        containerColor = ext.paper,
        floatingActionButton = {
            if (!isTabletWidth && !state.isBulkSelecting && state.activeScope !is CollectionScope.NeighborhoodScope) {
                val fabInteraction = remember { MutableInteractionSource() }
                ExtendedFloatingActionButton(
                    onClick = { viewModel.createNewNote() },
                    expanded = fabExpanded,
                    interactionSource = fabInteraction,
                    icon = { Icon(Icons.Outlined.Edit, contentDescription = "New note") },
                    text = { Text("New note", style = MaterialTheme.typography.labelLarge.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold)) },
                    shape = RoundedCornerShape(20.dp),
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier
                        .navigationBarsPadding()
                        .expressivePressScale(fabInteraction, pressedScale = 0.94f),
                )
            }
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .padding(bottom = innerPadding.calculateBottomPadding()),
        ) {
            when {
                state.isBulkSelecting -> {
                    val selectedNotes = filteredNotes.filter { it.id in state.bulkSelectedIds }
                    ContextualBulkActionBar(
                        selectedCount = state.bulkSelectedIds.size,
                        allFavorites = selectedNotes.isNotEmpty() && selectedNotes.all { it.favorite },
                        allArchived = selectedNotes.isNotEmpty() && selectedNotes.all { it.archived },
                        showOrganize = state.activeScope == CollectionScope.Inbox || selectedNotes.any { !it.organized },
                        onClear = { viewModel.clearBulkSelection() },
                        onSelectAll = { viewModel.selectAllVisible(filteredNotes.map { it.id }) },
                        onToggleFavorite = { viewModel.applyBulkAction("favorite", filteredNotes.map { it.id }) },
                        onOrganize = { viewModel.applyBulkAction("organize", filteredNotes.map { it.id }) },
                        onArchiveOrRestore = { viewModel.applyBulkAction("archive", filteredNotes.map { it.id }) },
                        onDelete = { viewModel.applyBulkAction("delete", filteredNotes.map { it.id }) },
                    )
                }
                state.isSearching -> {
                    ActiveSearchHeader(state = state, scopeLabel = scopeHeadline, viewModel = viewModel)
                }
                else -> {
                    DockedSearchAppBar(
                        vaultName = activeVault?.label ?: "Tolaria",
                        vaultIndex = vaultIndex,
                        isGit = activeVault?.isGit == true,
                        isSyncing = state.isSyncing,
                        syncRecord = state.syncRecord,
                        showMenuButton = showDrawerButton,
                        elevated = listScrolled,
                        onOpenDrawer = { viewModel.setDrawerOpen(true) },
                        onStartSearch = { viewModel.startSearch() },
                        onSyncClick = { viewModel.pushOverlay(ActiveOverlay.SyncStatus) },
                        onVaultSwitcherClick = { viewModel.pushOverlay(ActiveOverlay.VaultSwitcher) },
                    )
                }
            }

            if (state.activeScope is CollectionScope.NeighborhoodScope && snapshot != null && !state.isSearching) {
                NeighborhoodListBody(
                    focusNoteId = state.activeScope.sourceNoteId,
                    state = state,
                    viewModel = viewModel,
                    vaultRoot = vaultRoot,
                )
                return@Column
            }

            if (!state.isSearching) {
                CollectionScopeHeader(
                    headline = scopeHeadline,
                    count = filteredNotes.size,
                    state = state,
                    isKanbanCapable = isKanbanCapable,
                    isKanbanActive = isKanbanActive,
                    viewModel = viewModel,
                )
            }

            val showArchiveScopePills = !state.isSearching && state.activeScope.supportsArchiveFilter
            if (showArchiveScopePills) {
                Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp).width(220.dp)) {
                    TolariaSegmentedSelector(
                        options = listOf(
                            ScopeArchiveFilter.OPEN to "Open",
                            ScopeArchiveFilter.ARCHIVED to "Archived",
                        ),
                        selected = state.scopeArchiveFilter,
                        onSelect = { viewModel.setScopeArchiveFilter(it) },
                    )
                }
            }

            val isGitVault = activeVault?.isGit == true
            val contentBody: @Composable () -> Unit = {
                if (isKanbanActive && !state.isSearching && snapshot != null) {
                    KanbanBoardPane(
                        notes = filteredNotes,
                        initialPresentation = kanbanPresentation ?: KanbanPresentation(groupBy = "status"),
                        state = state,
                        isTabletWidth = isTabletWidth,
                        viewModel = viewModel,
                    )
                } else if (filteredNotes.isEmpty()) {
                    EmptyCollectionView(
                        title = if (state.isSearching) "No matches" else "Nothing in $scopeHeadline",
                        subtitle = if (state.isSearching) {
                            "Try a different query or switch to All notes."
                        } else if (state.activeScope == CollectionScope.Inbox) {
                            "Notes you capture start here until you mark them organized."
                        } else {
                            "Create a new note or adjust filters to populate this collection."
                        },
                        actionLabel = if (state.isSearching) "Clear search" else "New note",
                        onAction = {
                            if (state.isSearching) viewModel.endSearch() else viewModel.createNewNote()
                        },
                    )
                } else {
                    val dayGroups = remember(filteredNotes, state.isSearching, state.sortSpec) {
                        if (state.isSearching || state.sortSpec.startsWith("title")) {
                            listOf(DayGroup(if (state.isSearching) "Results (${filteredNotes.size})" else "Notes", filteredNotes))
                        } else {
                            groupNotesByRecency(filteredNotes)
                        }
                    }
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 104.dp),
                    ) {
                        dayGroups.forEach { group ->
                            item(key = "hdr:${group.label}") {
                                SectionHeadingLabel(text = group.label)
                            }
                            item(key = "grp:${group.label}") {
                                GroupedCardContainer {
                                    group.notes.forEach { note ->
                                        val chips = remember(note, displayFields, snapshot?.typeDefinitions, displayModes) {
                                            NoteLibraryEngine.displayChipsForNote(
                                                note = note,
                                                explicitKeys = displayFields,
                                                typeDefinitions = snapshot?.typeDefinitions.orEmpty(),
                                                displayModes = displayModes,
                                            )
                                        }
                                        NoteRowCard(
                                            note = note,
                                            chips = chips,
                                            isActive = isTabletWidth && note.id == state.editor.noteId,
                                            isBulkSelected = note.id in state.bulkSelectedIds,
                                            isBulkMode = state.isBulkSelecting,
                                            isPendingSync = note.relativePath in pendingPaths,
                                            isInboxScope = state.activeScope == CollectionScope.Inbox,
                                            previewLines = state.settings.previewLines,
                                            showThumbnail = state.settings.showThumbnails,
                                            vaultRoot = vaultRoot,
                                            searchHighlight = if (state.isSearching) state.searchQuery else "",
                                            onOpen = {
                                                if (state.isBulkSelecting) {
                                                    viewModel.toggleBulkSelect(note.id)
                                                } else {
                                                    if (state.isSearching) viewModel.submitSearchQuery()
                                                    viewModel.openNote(note.id)
                                                }
                                            },
                                            onLongPress = { viewModel.toggleBulkSelect(note.id) },
                                            onSwipeStar = {
                                                viewModel.applyWorkspaceEdit(
                                                    WorkspaceEdit.ToggleFavorite(note.id),
                                                    if (note.favorite) "Removed from Favorites" else "Added to Favorites",
                                                )
                                            },
                                            onSwipePrimary = {
                                                when {
                                                    note.archived -> viewModel.applyWorkspaceEdit(WorkspaceEdit.SetArchived(note.id, false), "Restored")
                                                    state.activeScope == CollectionScope.Inbox -> viewModel.applyWorkspaceEdit(WorkspaceEdit.SetOrganized(note.id, true), "Marked organized")
                                                    else -> viewModel.applyWorkspaceEdit(WorkspaceEdit.SetArchived(note.id, true), "Archived")
                                                }
                                            },
                                            onSwipeDelete = {
                                                viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteNote(note.id), "Deleted ${note.title}")
                                            },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Box(modifier = Modifier.weight(1f)) {
                if (isGitVault && !isKanbanActive && !state.isSearching) {
                    PullToRefreshBox(
                        isRefreshing = state.isSyncing,
                        onRefresh = { viewModel.triggerManualSync() },
                        modifier = Modifier.fillMaxSize(),
                    ) {
                        contentBody()
                    }
                } else {
                    contentBody()
                }
                // Subtle bottom paper fade scrim behind Phone Extended FAB matching prototype `.t-foot`
                if (!isTabletWidth && !state.isBulkSelecting && !isKanbanActive) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .fillMaxWidth()
                            .height(68.dp)
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(Color.Transparent, ext.paper.copy(alpha = 0.88f), ext.paper),
                                ),
                            ),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ActiveSearchHeader(
    state: WorkspaceUiState,
    scopeLabel: String,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val types = remember(state.snapshot?.typeDefinitions) {
        state.snapshot?.typeDefinitions?.keys?.sorted().orEmpty().take(5)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp),
            shape = RoundedCornerShape(28.dp),
            color = ext.well,
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { viewModel.endSearch() }, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Close search")
                }
                Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (state.searchQuery.isEmpty()) {
                        Text(
                            text = if (state.searchAllVault) "Search all notes…" else "Search in $scopeLabel…",
                            style = MaterialTheme.typography.bodyLarge,
                            color = ext.textFaint,
                        )
                    }
                    BasicTextField(
                        value = state.searchQuery,
                        onValueChange = { viewModel.updateSearchQuery(it) },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { viewModel.submitSearchQuery() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (state.searchQuery.isNotEmpty()) {
                    IconButton(onClick = { viewModel.updateSearchQuery("") }, modifier = Modifier.size(48.dp)) {
                        Icon(Icons.Outlined.Close, contentDescription = "Clear search")
                    }
                }
            }
        }

        val chipColors = tolariaFilterChipColors()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FilterChip(selected = state.searchAllVault, onClick = { viewModel.setSearchAllVault(true) }, colors = chipColors, label = { Text("All notes") })
            FilterChip(selected = !state.searchAllVault, onClick = { viewModel.setSearchAllVault(false) }, colors = chipColors, label = { Text("In $scopeLabel") })
            FilterChip(selected = "favorites" in state.searchFilterChips, onClick = { viewModel.toggleSearchChip("favorites") }, colors = chipColors, label = { Text("Favorites") })
            FilterChip(selected = "unorganized" in state.searchFilterChips, onClick = { viewModel.toggleSearchChip("unorganized") }, colors = chipColors, label = { Text("Inbox") })
            FilterChip(selected = "archived" in state.searchFilterChips, onClick = { viewModel.toggleSearchChip("archived") }, colors = chipColors, label = { Text("Archived") })
            types.forEach { t ->
                val key = "type:$t"
                FilterChip(selected = key in state.searchFilterChips, onClick = { viewModel.toggleSearchChip(key) }, colors = chipColors, label = { Text(t) })
            }
        }

        if (state.searchQuery.isEmpty() && state.recentSearches.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                state.recentSearches.forEach { q ->
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = ext.tile,
                        modifier = Modifier.clickable { viewModel.updateSearchQuery(q) },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Outlined.History, contentDescription = null, modifier = Modifier.size(14.dp), tint = ext.textSecondary)
                            Text(q, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CollectionScopeHeader(
    headline: String,
    count: Int,
    state: WorkspaceUiState,
    isKanbanCapable: Boolean,
    isKanbanActive: Boolean,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    var sortMenuOpen by remember { mutableStateOf(false) }
    var moreMenuOpen by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 18.dp, end = 8.dp, top = 8.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = headline,
            style = MaterialTheme.typography.displaySmall,
            color = ext.textHeading,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.width(10.dp))
        AnimatedCountBadge(count = count)
        Spacer(Modifier.weight(1f))

        if (isKanbanCapable) {
            IconButton(onClick = { viewModel.toggleKanbanOverride(isKanbanActive) }, modifier = Modifier.size(44.dp)) {
                Icon(
                    imageVector = if (isKanbanActive) Icons.AutoMirrored.Outlined.ViewList else Icons.Outlined.ViewColumn,
                    contentDescription = if (isKanbanActive) "Switch to list view" else "Switch to Kanban board",
                    tint = MaterialTheme.colorScheme.primary,
                )
            }
        }

        Box {
            IconButton(onClick = { sortMenuOpen = true }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.AutoMirrored.Outlined.Sort, contentDescription = "Sort notes", tint = ext.textSecondary)
            }
            DropdownMenu(expanded = sortMenuOpen, onDismissRequest = { sortMenuOpen = false }) {
                listOf(
                    "modified:desc" to "Modified (newest)",
                    "modified:asc" to "Modified (oldest)",
                    "created:desc" to "Created (newest)",
                    "title:asc" to "Title (A–Z)",
                    "title:desc" to "Title (Z–A)",
                ).forEach { (spec, label) ->
                    DropdownMenuItem(
                        text = { Text(if (state.sortSpec == spec) "✓ $label" else label) },
                        onClick = { sortMenuOpen = false; viewModel.setSortSpec(spec) },
                    )
                }
            }
        }

        Box {
            IconButton(onClick = { moreMenuOpen = true }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Outlined.MoreVert, contentDescription = "Collection options", tint = ext.textSecondary)
            }
            DropdownMenu(expanded = moreMenuOpen, onDismissRequest = { moreMenuOpen = false }) {
                DropdownMenuItem(
                    text = { Text("Customize list fields") },
                    leadingIcon = { Icon(Icons.Outlined.Tune, contentDescription = null) },
                    onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.CustomizeList) },
                )
                if (state.activeScope is CollectionScope.TypeScope) {
                    DropdownMenuItem(
                        text = { Text("Edit Type definition") },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.TypeEditor(state.activeScope.typeName)) },
                    )
                }
                if (state.activeScope is CollectionScope.SavedViewScope) {
                    DropdownMenuItem(
                        text = { Text("Edit Saved View") },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.ViewEditor(state.activeScope.viewId)) },
                    )
                }
                DropdownMenuItem(text = { Text("Command palette") }, onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.CommandPalette) })
                DropdownMenuItem(text = { Text("Reload vault") }, onClick = { moreMenuOpen = false; viewModel.reloadVaultFromDisk() })
            }
        }
    }
}

@Composable
private fun NeighborhoodListBody(
    focusNoteId: String,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    vaultRoot: File?,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val focusNote = snapshot.noteById(focusNoteId) ?: return
    val neighborhood = remember(snapshot, focusNoteId) { NeighborhoodBuilder.build(focusNote, snapshot.notes) }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconButton(onClick = { viewModel.selectScope(CollectionScope.Inbox) }, modifier = Modifier.size(44.dp)) {
                Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Exit neighborhood")
            }
            Column(modifier = Modifier.weight(1f)) {
                Text("NEIGHBORHOOD", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(focusNote.title, style = MaterialTheme.typography.titleLarge, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            TextButton(onClick = { viewModel.openNote(focusNote.id) }) { Text("Open focus") }
        }

        if (neighborhood.groups.isEmpty()) {
            EmptyCollectionView(
                title = "No linked notes yet",
                subtitle = "Links, relationships, and backlinks for ${focusNote.title} will appear here.",
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 12.dp, end = 12.dp, bottom = 96.dp),
            ) {
                neighborhood.groups.forEach { group ->
                    item(key = "nh:${group.id}") {
                        SectionHeadingLabel(text = "${group.label} (${group.notes.size})")
                    }
                    item(key = "nhg:${group.id}") {
                        GroupedCardContainer {
                            group.notes.forEach { note ->
                                val chips = NoteLibraryEngine.displayChipsForNote(
                                    note = note,
                                    explicitKeys = listOf("type", "status"),
                                    typeDefinitions = snapshot.typeDefinitions,
                                    displayModes = snapshot.vaultConfig.resolvedDisplayModes(),
                                )
                                NoteRowCard(
                                    note = note,
                                    chips = chips,
                                    isActive = note.id == state.editor.noteId,
                                    isBulkSelected = false,
                                    isBulkMode = true,
                                    isPendingSync = note.relativePath in state.syncRecord.pendingPaths,
                                    isInboxScope = false,
                                    previewLines = state.settings.previewLines,
                                    showThumbnail = state.settings.showThumbnails,
                                    vaultRoot = vaultRoot,
                                    onOpen = { viewModel.openNote(note.id) },
                                    onLongPress = {},
                                    onSwipeStar = {},
                                    onSwipePrimary = {},
                                    onSwipeDelete = {},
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
fun KanbanBoardPane(
    notes: List<Note>,
    initialPresentation: KanbanPresentation,
    state: WorkspaceUiState,
    isTabletWidth: Boolean,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    var presentation by remember(state.activeScope, initialPresentation) { mutableStateOf(initialPresentation) }
    val columns = remember(notes, presentation) { KanbanEngine.buildColumns(notes, presentation) }

    var renameColumnTarget by remember { mutableStateOf<KanbanColumn?>(null) }
    var renameColumnInput by remember { mutableStateOf("") }
    var moveCardTarget by remember { mutableStateOf<Note?>(null) }

    fun persistPresentationIfSavedView(next: KanbanPresentation) {
        presentation = next
        val svScope = state.activeScope as? CollectionScope.SavedViewScope ?: return
        val existing = state.snapshot?.views?.firstOrNull { it.id == svScope.viewId } ?: return
        viewModel.applyWorkspaceEdit(
            WorkspaceEdit.UpdateView(existing.id, existing.definition.copy(kanban = next)),
            recordUndo = false,
        )
    }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Grouped by ${presentation.groupBy}", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
            val chipColors = tolariaFilterChipColors()
            FilterChip(
                selected = presentation.showEmptyColumns,
                onClick = { persistPresentationIfSavedView(presentation.copy(showEmptyColumns = !presentation.showEmptyColumns)) },
                colors = chipColors,
                label = { Text("Show empty") },
            )
            presentation.hiddenColumns.forEach { hiddenCol ->
                FilterChip(
                    selected = false,
                    onClick = { persistPresentationIfSavedView(presentation.copy(hiddenColumns = presentation.hiddenColumns - hiddenCol)) },
                    colors = chipColors,
                    label = { Text("Restore: ${hiddenCol.ifEmpty { "None" }}") },
                )
            }
        }

        if (columns.isEmpty()) {
            EmptyCollectionView(
                icon = Icons.Outlined.Dashboard,
                title = "No visible columns",
                subtitle = "Create a note or restore hidden columns to populate this board.",
                actionLabel = "New note",
                onAction = { viewModel.createNewNote() },
            )
        } else if (isTabletWidth) {
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                columns.forEachIndexed { idx, col ->
                    KanbanColumnCard(
                        column = col,
                        canMoveLeft = idx > 0,
                        canMoveRight = idx < columns.lastIndex,
                        onOpenNote = { viewModel.openNote(it.id) },
                        onMoveCard = { moveCardTarget = it },
                        onAddCard = {
                            val typeName = (state.activeScope as? CollectionScope.TypeScope)?.typeName ?: "Note"
                            val statusVal = if (presentation.groupBy.equals("status", true) && col.value.isNotEmpty()) col.value else null
                            viewModel.createNewNote(explicitDefaults = CreateNoteDefaults(type = typeName, status = statusVal))
                        },
                        onMoveColumn = { dir ->
                            val order = columns.map { it.value }.toMutableList()
                            val targetIdx = if (dir == MoveDirection.UP) idx - 1 else idx + 1
                            if (targetIdx in order.indices) {
                                val item = order.removeAt(idx)
                                order.add(targetIdx, item)
                                persistPresentationIfSavedView(presentation.copy(columnOrder = order))
                            }
                        },
                        onToggleCollapse = {
                            val next = if (col.value in presentation.collapsedColumns) presentation.collapsedColumns - col.value
                            else presentation.collapsedColumns + col.value
                            persistPresentationIfSavedView(presentation.copy(collapsedColumns = next))
                        },
                        onHideColumn = {
                            persistPresentationIfSavedView(presentation.copy(hiddenColumns = (presentation.hiddenColumns + col.value).distinct()))
                        },
                        onRenameColumn = {
                            renameColumnTarget = col
                            renameColumnInput = col.value
                        },
                        modifier = Modifier.width(if (col.isCollapsed) 92.dp else 300.dp).fillMaxHeight(),
                    )
                }
            }
        } else {
            val pagerState = rememberPagerState(pageCount = { columns.size })
            Column(modifier = Modifier.fillMaxSize()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.Center,
                ) {
                    columns.forEachIndexed { idx, col ->
                        val active = idx == pagerState.currentPage
                        val dotWidth by animateDpAsState(
                            targetValue = if (active) 22.dp else 6.dp,
                            animationSpec = spring(dampingRatio = 0.72f, stiffness = 420f),
                            label = "kanbanDotWidth",
                        )
                        val dotColor by animateColorAsState(
                            targetValue = if (active) MaterialTheme.colorScheme.primary else ext.line,
                            label = "kanbanDotColor",
                        )
                        Box(
                            modifier = Modifier
                                .padding(horizontal = 3.dp)
                                .height(6.dp)
                                .width(dotWidth)
                                .clip(CircleShape)
                                .background(dotColor)
                                .semantics { contentDescription = "Column ${col.displayTitle}" },
                        )
                    }
                }
                HorizontalPager(
                    state = pagerState,
                    contentPadding = PaddingValues(horizontal = 12.dp),
                    pageSpacing = 12.dp,
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                ) { page ->
                    val col = columns[page]
                    KanbanColumnCard(
                        column = col,
                        canMoveLeft = page > 0,
                        canMoveRight = page < columns.lastIndex,
                        onOpenNote = { viewModel.openNote(it.id) },
                        onMoveCard = { moveCardTarget = it },
                        onAddCard = {
                            val typeName = (state.activeScope as? CollectionScope.TypeScope)?.typeName ?: "Note"
                            val statusVal = if (presentation.groupBy.equals("status", true) && col.value.isNotEmpty()) col.value else null
                            viewModel.createNewNote(explicitDefaults = CreateNoteDefaults(type = typeName, status = statusVal))
                        },
                        onMoveColumn = { dir ->
                            val order = columns.map { it.value }.toMutableList()
                            val targetIdx = if (dir == MoveDirection.UP) page - 1 else page + 1
                            if (targetIdx in order.indices) {
                                val item = order.removeAt(page)
                                order.add(targetIdx, item)
                                persistPresentationIfSavedView(presentation.copy(columnOrder = order))
                            }
                        },
                        onToggleCollapse = {
                            val next = if (col.value in presentation.collapsedColumns) presentation.collapsedColumns - col.value
                            else presentation.collapsedColumns + col.value
                            persistPresentationIfSavedView(presentation.copy(collapsedColumns = next))
                        },
                        onHideColumn = {
                            persistPresentationIfSavedView(presentation.copy(hiddenColumns = (presentation.hiddenColumns + col.value).distinct()))
                        },
                        onRenameColumn = {
                            renameColumnTarget = col
                            renameColumnInput = col.value
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
    }

    moveCardTarget?.let { card ->
        AlertDialog(
            onDismissRequest = { moveCardTarget = null },
            title = { Text("Move \"${card.title}\"") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    columns.forEach { targetCol ->
                        TextButton(
                            onClick = {
                                viewModel.applyWorkspaceEdit(
                                    WorkspaceEdit.UpdateProperty(card.id, presentation.groupBy, PropertyValue.Text(targetCol.value)),
                                    "Moved to ${targetCol.displayTitle}",
                                )
                                moveCardTarget = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(targetCol.displayTitle, modifier = Modifier.fillMaxWidth())
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { moveCardTarget = null }) { Text("Cancel") } },
        )
    }

    renameColumnTarget?.let { col ->
        AlertDialog(
            onDismissRequest = { renameColumnTarget = null },
            title = { Text("Rename column") },
            text = {
                OutlinedTextField(
                    value = renameColumnInput,
                    onValueChange = { renameColumnInput = it },
                    label = { Text("Column value") },
                    singleLine = true,
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        val trimmed = renameColumnInput.trim()
                        if (trimmed.isNotEmpty() && col.value.isNotEmpty()) {
                            val edits = col.notes.map { n ->
                                WorkspaceEdit.UpdateProperty(n.id, presentation.groupBy, PropertyValue.Text(trimmed))
                            }
                            if (edits.isNotEmpty()) {
                                viewModel.applyWorkspaceEdit(WorkspaceEdit.BulkEdit(edits), "Renamed column to $trimmed")
                            }
                        }
                        renameColumnTarget = null
                    },
                ) { Text("Rename") }
            },
            dismissButton = { TextButton(onClick = { renameColumnTarget = null }) { Text("Cancel") } },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun KanbanColumnCard(
    column: KanbanColumn,
    canMoveLeft: Boolean,
    canMoveRight: Boolean,
    onOpenNote: (Note) -> Unit,
    onMoveCard: (Note) -> Unit,
    onAddCard: () -> Unit,
    onMoveColumn: (MoveDirection) -> Unit,
    onToggleCollapse: () -> Unit,
    onHideColumn: () -> Unit,
    onRenameColumn: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    var menuOpen by remember { mutableStateOf(false) }
    val colTone = if (column.value.isBlank()) md.tolaria.android.model.Tone.GRAY else NoteLibraryEngine.statusTone(column.value)

    Surface(
        modifier = modifier.padding(bottom = 80.dp),
        shape = RoundedCornerShape(22.dp),
        color = ext.well,
    ) {
        Column(modifier = Modifier.fillMaxSize().padding(10.dp)) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { heading() }
                    .padding(start = 6.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(9.dp)
                        .clip(CircleShape)
                        .background(ext.toneInk(colTone)),
                )
                Text(
                    text = column.displayTitle,
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = ext.textHeading,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Surface(shape = RoundedCornerShape(10.dp), color = ext.toneContainer(colTone)) {
                    Text(
                        text = column.notes.size.toString(),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = ext.toneInk(colTone),
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
                IconButton(onClick = onAddCard, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Outlined.Add, contentDescription = "Add card in ${column.displayTitle}", modifier = Modifier.size(18.dp))
                }
                Box {
                    IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.Outlined.MoreVert, contentDescription = "Column options", modifier = Modifier.size(18.dp))
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        if (canMoveLeft) DropdownMenuItem(text = { Text("Move left") }, onClick = { menuOpen = false; onMoveColumn(MoveDirection.UP) })
                        if (canMoveRight) DropdownMenuItem(text = { Text("Move right") }, onClick = { menuOpen = false; onMoveColumn(MoveDirection.DOWN) })
                        DropdownMenuItem(text = { Text(if (column.isCollapsed) "Expand column" else "Collapse column") }, onClick = { menuOpen = false; onToggleCollapse() })
                        if (column.value.isNotEmpty()) DropdownMenuItem(text = { Text("Rename column") }, onClick = { menuOpen = false; onRenameColumn() })
                        DropdownMenuItem(text = { Text("Hide column") }, onClick = { menuOpen = false; onHideColumn() })
                    }
                }
            }

            if (!column.isCollapsed) {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                    items(column.notes, key = { it.id }) { note ->
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = ext.tile,
                            modifier = Modifier.fillMaxWidth().animateItem().clickable { onOpenNote(note) },
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TypeGlyphBadge(typeName = note.type, tone = note.typeTone, customIcon = note.icon, modifier = Modifier.size(28.dp))
                                    Text(
                                        text = note.title,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = ext.textHeading,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                                if (note.snippet.isNotBlank()) {
                                    Text(
                                        text = note.snippet,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = ext.textSecondary,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                if (note.tags.isNotEmpty()) {
                                    FlowRow(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        note.tags.take(3).forEach { tag ->
                                            NoteChipPill(
                                                chip = md.tolaria.android.core.library.NoteDisplayChip(
                                                    label = "#$tag",
                                                    tone = NoteLibraryEngine.tagTone(tag),
                                                ),
                                            )
                                        }
                                    }
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(text = formatRowTimestamp(note.modifiedAt), style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                                    TextButton(onClick = { onMoveCard(note) }, contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)) {
                                        Icon(Icons.Outlined.SwapHoriz, contentDescription = null, modifier = Modifier.size(15.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Move", style = MaterialTheme.typography.labelMedium)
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

private fun applySearchFilterChips(notes: List<Note>, chips: Set<String>): List<Note> {
    if (chips.isEmpty()) return notes
    return notes.filter { note ->
        chips.all { chip ->
            when {
                chip == "favorites" -> note.favorite
                chip == "unorganized" -> !note.organized && !note.archived
                chip == "archived" -> note.archived
                chip.startsWith("type:") -> NoteLibraryEngine.canonicalTypeMatches(note.type, chip.removePrefix("type:"))
                else -> true
            }
        }
    }
}

private fun resolveDisplayFieldsForScope(scope: CollectionScope, snapshot: WorkspaceSnapshot?): List<String> {
    if (snapshot == null) return listOf("type", "status", "tags")
    return when (scope) {
        CollectionScope.Inbox -> snapshot.vaultConfig.inbox?.noteListProperties ?: listOf("type", "status", "tags")
        CollectionScope.AllNotes -> snapshot.vaultConfig.allNotes?.noteListProperties ?: listOf("type", "status", "tags")
        CollectionScope.Favorites -> listOf("type", "status")
        CollectionScope.Archive -> listOf("type", "status")
        is CollectionScope.TypeScope -> snapshot.typeDefinitions[scope.typeName]?.listPropertiesDisplay.orEmpty().ifEmpty { listOf("status", "tags") }
        is CollectionScope.FolderScope -> listOf("type", "status", "tags")
        is CollectionScope.SavedViewScope -> snapshot.views.firstOrNull { it.id == scope.viewId }?.definition?.listPropertiesDisplay.orEmpty().ifEmpty { listOf("type", "status", "tags") }
        is CollectionScope.NeighborhoodScope -> listOf("type", "status")
    }
}

private fun groupNotesByRecency(notes: List<Note>): List<DayGroup> {
    val startOfToday = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    val startOfYesterday = startOfToday - 86_400_000L
    val startOfWeek = startOfToday - 7 * 86_400_000L

    val buckets = linkedMapOf<String, MutableList<Note>>()
    notes.forEach { n ->
        val ts = n.modifiedAt ?: 0L
        val key = when {
            ts >= startOfToday -> "Today"
            ts >= startOfYesterday -> "Yesterday"
            ts >= startOfWeek -> "Earlier this week"
            else -> "Earlier"
        }
        buckets.getOrPut(key) { mutableListOf() }.add(n)
    }
    return buckets.map { (k, v) -> DayGroup(k, v) }
}
