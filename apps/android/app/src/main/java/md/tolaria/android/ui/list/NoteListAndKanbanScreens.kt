package md.tolaria.android.ui.list

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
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
import androidx.compose.foundation.layout.defaultMinSize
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
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.KanbanColumn
import md.tolaria.android.core.library.KanbanEngine
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.library.ScopeArchiveFilter
import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.Note
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.Tone
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.model.WorkspaceSnapshot
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.AnimatedCountBadge
import md.tolaria.android.ui.components.ContextualBulkActionBar
import md.tolaria.android.ui.components.DateGroupHeading
import md.tolaria.android.ui.components.DockedSearchAppBar
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.NoteChipPill
import md.tolaria.android.ui.components.NoteRowCard
import md.tolaria.android.ui.components.NoteThumbnailPreview
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.PrototypeChromeBar
import md.tolaria.android.ui.components.PrototypeModalHost
import md.tolaria.android.ui.components.TolariaSegmentedSelector
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.StatusIndicatorIcon
import md.tolaria.android.ui.theme.TolariaIcons
import java.io.File
import java.util.Calendar

private data class DayGroup(
    val label: String,
    val notes: List<Note>,
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun NoteListPane(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    showDrawerButton: Boolean,
    isTabletWidth: Boolean,
    isSplitCompanion: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val haptics = LocalHapticFeedback.current
    val snapshot = state.snapshot
    val notes = snapshot?.notes.orEmpty()
    val activeVault = state.catalog.activeSummary()
    val vaultIndex = state.catalog.allEntries().indexOfFirst { it.isActive }.coerceAtLeast(0)
    val vaultRoot = remember(activeVault?.id) { viewModel.vaultRootForCurrent() }
    val pendingPaths = state.syncRecord.pendingPaths

    val kanbanPresentation = remember(snapshot, state.activeScope) {
        snapshot?.let { KanbanEngine.presentationForScope(it, state.activeScope) }
    }
    val isTrashScope = state.activeScope == CollectionScope.Trash
    val isKanbanCapable = !isTrashScope && state.activeScope !is CollectionScope.NeighborhoodScope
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
        if (snapshot == null || isTrashScope) return@remember emptyList<Note>()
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
    val listScrolled by remember {
        derivedStateOf { listState.firstVisibleItemIndex > 0 || listState.firstVisibleItemScrollOffset > 8 }
    }

    val scopeHeadline = when (val sc = state.activeScope) {
        is CollectionScope.NeighborhoodScope -> snapshot?.noteById(sc.sourceNoteId)?.title ?: "Neighborhood"
        else -> sc.displayTitle
    }

    val showPhoneFab = !isTabletWidth &&
        !state.isBulkSelecting &&
        !state.isSearching &&
        !isTrashScope &&
        state.activeScope != CollectionScope.Archive &&
        state.activeScope !is CollectionScope.NeighborhoodScope

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(ext.tile)
            .statusBarsPadding(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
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
                        onEditFields = { viewModel.pushOverlay(ActiveOverlay.BulkEditFields()) },
                        onToggleFavorite = { viewModel.applyBulkAction("favorite", filteredNotes.map { it.id }) },
                        onOrganize = { viewModel.applyBulkAction("organize", filteredNotes.map { it.id }) },
                        onArchiveOrRestore = { viewModel.applyBulkAction("archive", filteredNotes.map { it.id }) },
                        onDelete = { viewModel.applyBulkAction("delete", filteredNotes.map { it.id }) },
                    )
                }
                state.isSearching -> {
                    ActiveSearchHeader(
                        state = state,
                        vaultName = activeVault?.label ?: "Tolaria",
                        scopeLabel = scopeHeadline,
                        viewModel = viewModel,
                    )
                }
                else -> {
                    DockedSearchAppBar(
                        vaultName = activeVault?.label ?: "Tolaria",
                        vaultIndex = vaultIndex,
                        isGit = activeVault?.isGit == true,
                        isSyncing = state.isSyncing,
                        syncRecord = state.syncRecord,
                        showMenuButton = showDrawerButton,
                        isTabletMode = isTabletWidth,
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
                    isSplit = isSplitCompanion,
                )
                return@Column
            }

            if (!state.isSearching) {
                CollectionScopeHeader(
                    headline = scopeHeadline,
                    count = if (isTrashScope) state.trashedNotes.size else filteredNotes.size,
                    state = state,
                    isTrashScope = isTrashScope,
                    isKanbanCapable = isKanbanCapable,
                    isKanbanActive = isKanbanActive,
                    isSplit = isSplitCompanion,
                    visibleNoteIds = filteredNotes.map { it.id },
                    viewModel = viewModel,
                )
            }

            val showArchiveScopePills = !state.isSearching && state.activeScope.supportsArchiveFilter && !isKanbanActive
            if (showArchiveScopePills) {
                Box(modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp).width(220.dp)) {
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
                when {
                    isTrashScope && !state.isSearching -> {
                        RecentlyDeletedBody(state = state, viewModel = viewModel)
                    }
                    isKanbanActive && !state.isSearching && snapshot != null -> {
                        KanbanBoardPane(
                            notes = filteredNotes,
                            initialPresentation = kanbanPresentation ?: KanbanPresentation(groupBy = "status", showEmptyColumns = true),
                            state = state,
                            isTabletWidth = isTabletWidth,
                            vaultRoot = vaultRoot,
                            viewModel = viewModel,
                        )
                    }
                    filteredNotes.isEmpty() -> {
                        EmptyCollectionView(
                            icon = when {
                                state.isSearching -> PhosphorIcons.MagnifyingGlass
                                state.activeScope == CollectionScope.Favorites -> PhosphorIcons.Star
                                state.activeScope == CollectionScope.Archive -> PhosphorIcons.Archive
                                else -> PhosphorIcons.Tray
                            },
                            title = if (state.isSearching) "Nothing matches" else "Nothing in $scopeHeadline",
                            subtitle = when {
                                state.isSearching -> "Try a different phrase, remove a filter, or search across all notes."
                                state.activeScope == CollectionScope.Inbox -> "Capture a thought any time. Organize notes once they have a home."
                                state.activeScope == CollectionScope.Favorites -> "Star the notes you reach for most and they will stay here."
                                state.activeScope == CollectionScope.Archive -> "Finished notes you archive are tucked away here, ready to restore."
                                else -> "Create a new note or adjust filters to populate this collection."
                            },
                            actionLabel = if (state.isSearching) "Clear search" else if (state.activeScope == CollectionScope.Archive) null else "New note",
                            onAction = {
                                if (state.isSearching) viewModel.endSearch() else viewModel.createNewNote()
                            },
                        )
                    }
                    else -> {
                        val hasActiveSearchCriteria = state.searchQuery.isNotBlank() || state.searchFilterChips.isNotEmpty()
                        val dayGroups = remember(filteredNotes, state.isSearching, hasActiveSearchCriteria, state.sortSpec) {
                            when {
                                state.isSearching && !hasActiveSearchCriteria -> listOf(DayGroup("Recent", filteredNotes.take(12)))
                                state.isSearching -> listOf(DayGroup("Results · ${filteredNotes.size}", filteredNotes))
                                state.sortSpec.startsWith("title") -> listOf(DayGroup("Notes", filteredNotes))
                                else -> groupNotesByRecency(filteredNotes)
                            }
                        }
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = if (showPhoneFab) 104.dp else 40.dp),
                        ) {
                            dayGroups.forEachIndexed { groupIdx, group ->
                                item(key = "hdr:${group.label}") {
                                    DateGroupHeading(
                                        text = group.label,
                                        isFirst = groupIdx == 0,
                                        isSplit = isSplitCompanion,
                                        trailing = if (state.isSearching && hasActiveSearchCriteria && groupIdx == 0) {
                                            {
                                                TextButton(
                                                    onClick = {
                                                        viewModel.pushOverlay(
                                                            ActiveOverlay.ViewEditor(
                                                                editingViewId = null,
                                                                initialQuery = state.searchQuery,
                                                                initialFilterChips = state.searchFilterChips,
                                                            ),
                                                        )
                                                    },
                                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                                ) {
                                                    Icon(
                                                        imageVector = PhosphorIcons.Bookmark,
                                                        contentDescription = null,
                                                        tint = MaterialTheme.colorScheme.primary,
                                                        modifier = Modifier.size(16.dp),
                                                    )
                                                    Spacer(Modifier.width(5.dp))
                                                    Text(
                                                        text = "Save view",
                                                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                                        color = MaterialTheme.colorScheme.primary,
                                                    )
                                                }
                                            }
                                        } else null,
                                    )
                                }
                                items(
                                    count = group.notes.size,
                                    key = { idx -> "${group.label}:${group.notes[idx].id}" },
                                ) { idx ->
                                    val note = group.notes[idx]
                                    val prevActive = idx > 0 && isSplitCompanion && group.notes[idx - 1].id == state.editor.noteId
                                    val isActive = isSplitCompanion && note.id == state.editor.noteId
                                    val chips = remember(note, displayFields, snapshot?.typeDefinitions, displayModes) {
                                        if (displayFields.isEmpty()) emptyList()
                                        else NoteLibraryEngine.displayChipsForNote(
                                            note = note,
                                            explicitKeys = displayFields,
                                            typeDefinitions = snapshot?.typeDefinitions.orEmpty(),
                                            displayModes = displayModes,
                                        )
                                    }
                                    NoteRowCard(
                                        note = note,
                                        chips = chips,
                                        isActive = isActive,
                                        isBulkSelected = note.id in state.bulkSelectedIds,
                                        isBulkMode = state.isBulkSelecting,
                                        isPendingSync = note.relativePath in pendingPaths,
                                        isInboxScope = state.activeScope == CollectionScope.Inbox,
                                        previewLines = state.settings.previewLines,
                                        showThumbnail = state.settings.showThumbnails,
                                        vaultRoot = vaultRoot,
                                        searchHighlight = if (state.isSearching) state.searchQuery else "",
                                        isSplitLayout = isSplitCompanion,
                                        showTopDivider = idx > 0 && !prevActive && !isActive,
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
                                    )
                                }
                            }
                        }
                    }
                }
            }

            Box(modifier = Modifier.weight(1f)) {
                if (isGitVault && !isKanbanActive && !state.isSearching && !isTrashScope) {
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
            }
        }

        // Bottom white fade scrim + Circular 56dp Tolaria Blue FAB (tap = new note, long-press = templates)
        if (showPhoneFab) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(64.dp)
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, ext.tile.copy(alpha = 0.92f), ext.tile),
                        ),
                    ),
            )
            val fabInteraction = remember { MutableInteractionSource() }
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .navigationBarsPadding()
                    .padding(end = 18.dp, bottom = 22.dp)
                    .size(56.dp)
                    .expressivePressScale(fabInteraction, pressedScale = 0.91f)
                    .shadow(8.dp, CircleShape, ambientColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.35f), spotColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.45f))
                    .clip(CircleShape)
                    .combinedClickable(
                        interactionSource = fabInteraction,
                        indication = LocalIndication.current,
                        onClick = { viewModel.createNewNote() },
                        onLongClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            viewModel.pushOverlay(ActiveOverlay.CreateFromTemplate)
                        },
                    ),
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = PhosphorIcons.NotePencil,
                        contentDescription = "New note",
                        modifier = Modifier.size(25.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun ActiveSearchHeader(
    state: WorkspaceUiState,
    vaultName: String,
    scopeLabel: String,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val topTypes = remember(state.snapshot?.typeDefinitions, state.snapshot?.notes) {
        val defs = state.snapshot?.typeDefinitions.orEmpty()
        val ordered = defs.values
            .filter { it.visible }
            .sortedWith(compareBy({ it.order ?: Int.MAX_VALUE }, { it.name }))
            .map { it.name to (it.tone ?: Tone.ORANGE) }
        ordered.ifEmpty { listOf("Meeting" to Tone.ORANGE, "Project" to Tone.BLUE, "Book" to Tone.RED) }.take(4)
    }
    val topFolders = remember(state.snapshot?.folderPaths) {
        state.snapshot?.folderPaths.orEmpty().take(3)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(ext.tile),
    ) {
        // Search input row with 2dp Tolaria Blue bottom border (`.t-searchbar` in top-active.png)
        Column(modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(58.dp)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { viewModel.endSearch() }, modifier = Modifier.size(48.dp)) {
                    Icon(
                        imageVector = PhosphorIcons.ArrowLeft,
                        contentDescription = "Close search",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(22.dp),
                    )
                }
                Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                    if (state.searchQuery.isEmpty()) {
                        Text(
                            text = "Search in $vaultName",
                            style = MaterialTheme.typography.bodyLarge.copy(fontSize = 17.sp),
                            color = ext.textFaint,
                        )
                    }
                    BasicTextField(
                        value = state.searchQuery,
                        onValueChange = { viewModel.updateSearchQuery(it) },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyLarge.copy(
                            fontSize = 17.sp,
                            color = ext.textHeading,
                        ),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                        keyboardActions = KeyboardActions(onSearch = { viewModel.submitSearchQuery() }),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                if (state.searchQuery.isNotEmpty()) {
                    IconButton(onClick = { viewModel.updateSearchQuery("") }, modifier = Modifier.size(44.dp)) {
                        Icon(
                            imageVector = PhosphorIcons.X,
                            contentDescription = "Clear search",
                            tint = ext.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
                    .height(2.dp)
                    .background(MaterialTheme.colorScheme.primary),
            )
        }

        // Row 1: Scope pills (`✓ All notes` vs `Inbox`)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SearchScopeChip(
                label = "All notes",
                selected = state.searchAllVault,
                onClick = { viewModel.setSearchAllVault(true) },
            )
            if (state.activeScope != CollectionScope.AllNotes) {
                SearchScopeChip(
                    label = scopeLabel,
                    selected = !state.searchAllVault,
                    onClick = { viewModel.setSearchAllVault(false) },
                )
            }
        }

        // Row 2: Horizontal semantic filter chips (`Meeting`, `Work`, `Starred`, `Open tasks`, ...)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            topTypes.forEach { (typeName, tone) ->
                val key = "type:$typeName"
                SearchFilterToken(
                    label = typeName,
                    icon = TolariaIcons.forIconOrType(null, typeName),
                    iconTint = ext.toneInk(tone),
                    selected = key in state.searchFilterChips,
                    onClick = { viewModel.toggleSearchChip(key) },
                )
            }
            topFolders.forEach { folder ->
                val key = "folder:$folder"
                SearchFilterToken(
                    label = folder.substringAfterLast('/'),
                    icon = PhosphorIcons.Folder,
                    iconTint = MaterialTheme.colorScheme.primary,
                    selected = key in state.searchFilterChips,
                    onClick = { viewModel.toggleSearchChip(key) },
                )
            }
            SearchFilterToken(
                label = "Starred",
                icon = PhosphorIcons.Star,
                iconTint = ext.gold,
                selected = "favorites" in state.searchFilterChips,
                onClick = { viewModel.toggleSearchChip("favorites") },
            )
            SearchFilterToken(
                label = "Open tasks",
                icon = PhosphorIcons.ListChecks,
                iconTint = MaterialTheme.colorScheme.primary,
                selected = "tasks" in state.searchFilterChips,
                onClick = { viewModel.toggleSearchChip("tasks") },
            )
            SearchFilterToken(
                label = "Archived",
                icon = PhosphorIcons.Archive,
                iconTint = ext.textSecondary,
                selected = "archived" in state.searchFilterChips,
                onClick = { viewModel.toggleSearchChip("archived") },
            )
        }

        HorizontalDivider(thickness = 1.dp, color = ext.line)
    }
}

@Composable
private fun SearchScopeChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val shape = if (selected) RoundedCornerShape(20.dp) else RoundedCornerShape(10.dp)
    Surface(
        onClick = onClick,
        shape = shape,
        color = if (selected) MaterialTheme.colorScheme.primaryContainer else ext.tile,
        border = if (selected) null else BorderStroke(1.dp, ext.outline),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (selected) {
                Icon(
                    imageVector = PhosphorIcons.Check,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.size(15.dp),
                )
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge.copy(
                    fontSize = 14.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                ),
                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
            )
        }
    }
}

@Composable
private fun SearchFilterToken(
    label: String,
    icon: ImageVector,
    iconTint: Color,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val shape = if (selected) RoundedCornerShape(20.dp) else RoundedCornerShape(10.dp)
    Surface(
        onClick = onClick,
        shape = shape,
        color = if (selected) MaterialTheme.colorScheme.primaryContainer else ext.tile,
        border = if (selected) null else BorderStroke(1.dp, ext.outline),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Icon(
                imageVector = if (selected) PhosphorIcons.Check else icon,
                contentDescription = null,
                tint = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else iconTint,
                modifier = Modifier.size(16.dp),
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge.copy(
                    fontSize = 14.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                ),
                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
            )
        }
    }
}

@Composable
private fun CollectionScopeHeader(
    headline: String,
    count: Int,
    state: WorkspaceUiState,
    isTrashScope: Boolean,
    isKanbanCapable: Boolean,
    isKanbanActive: Boolean,
    isSplit: Boolean,
    visibleNoteIds: List<String>,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    var moreMenuOpen by remember { mutableStateOf(false) }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = if (isSplit) 50.dp else 52.dp)
            .padding(
                start = if (isSplit) 17.dp else 20.dp,
                end = 8.dp,
                top = 8.dp,
                bottom = 2.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = headline,
            style = MaterialTheme.typography.displaySmall.copy(
                fontSize = if (isSplit) 30.sp else 36.sp,
                lineHeight = if (isSplit) 34.sp else 41.sp,
            ),
            color = ext.textHeading,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        Spacer(Modifier.width(if (isSplit) 8.dp else 10.dp))
        AnimatedCountBadge(count = count)
        Spacer(Modifier.weight(1f))

        if (isTrashScope) {
            IconButton(
                onClick = { viewModel.pushOverlay(ActiveOverlay.TrashPurgeConfirm(null)) },
                enabled = state.trashedNotes.isNotEmpty(),
                modifier = Modifier.size(44.dp),
            ) {
                Icon(
                    imageVector = PhosphorIcons.Trash,
                    contentDescription = "Empty trash",
                    tint = if (state.trashedNotes.isNotEmpty()) ext.errorText else ext.textFaint,
                    modifier = Modifier.size(21.dp),
                )
            }
        } else {
            if (isKanbanCapable) {
                IconButton(
                    onClick = { viewModel.toggleKanbanOverride(isKanbanActive) },
                    modifier = Modifier.size(44.dp),
                ) {
                    Icon(
                        imageVector = if (isKanbanActive) PhosphorIcons.List else PhosphorIcons.Columns,
                        contentDescription = if (isKanbanActive) "Switch to list view" else "Switch to board view",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(21.dp),
                    )
                }
            }

            Box {
                IconButton(onClick = { moreMenuOpen = true }, modifier = Modifier.size(44.dp)) {
                    Icon(
                        imageVector = PhosphorIcons.DotsVertical,
                        contentDescription = "Collection options",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(21.dp),
                    )
                }
                DropdownMenu(
                    expanded = moreMenuOpen,
                    onDismissRequest = { moreMenuOpen = false },
                    containerColor = ext.panel,
                ) {
                    DropdownMenuItem(
                        text = { Text("Customize list") },
                        leadingIcon = { Icon(PhosphorIcons.SlidersHorizontal, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.CustomizeList) },
                    )
                    DropdownMenuItem(
                        text = { Text(if (state.sortSpec == "modified:desc") "Sort: Title (A–Z)" else "Sort: Recent first") },
                        leadingIcon = { Icon(PhosphorIcons.SortDown, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = {
                            moreMenuOpen = false
                            viewModel.setSortSpec(if (state.sortSpec == "modified:desc") "title:asc" else "modified:desc")
                        },
                    )
                    if (visibleNoteIds.isNotEmpty()) {
                        DropdownMenuItem(
                            text = { Text("Select notes") },
                            leadingIcon = { Icon(PhosphorIcons.SelectAll, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = {
                                moreMenuOpen = false
                                viewModel.toggleBulkSelect(visibleNoteIds.first())
                            },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("New from template") },
                        leadingIcon = { Icon(PhosphorIcons.Cards, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.CreateFromTemplate) },
                    )
                    DropdownMenuItem(
                        text = { Text("Checklists") },
                        leadingIcon = { Icon(PhosphorIcons.ListChecks, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.Checklists) },
                    )
                    if (state.activeScope is CollectionScope.TypeScope) {
                        DropdownMenuItem(
                            text = { Text("Edit Type definition") },
                            leadingIcon = { Icon(PhosphorIcons.Tag, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.TypeEditor(state.activeScope.typeName)) },
                        )
                    }
                    if (state.activeScope is CollectionScope.SavedViewScope) {
                        DropdownMenuItem(
                            text = { Text("Edit Saved View") },
                            leadingIcon = { Icon(PhosphorIcons.Bookmark, contentDescription = null, modifier = Modifier.size(18.dp)) },
                            onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.ViewEditor(state.activeScope.viewId)) },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("Command palette") },
                        leadingIcon = { Icon(PhosphorIcons.Command, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.CommandPalette) },
                    )
                    DropdownMenuItem(
                        text = { Text("Switch vault") },
                        leadingIcon = { Icon(PhosphorIcons.Stack, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.VaultSwitcher) },
                    )
                    DropdownMenuItem(
                        text = { Text("Settings") },
                        leadingIcon = { Icon(PhosphorIcons.Gear, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { moreMenuOpen = false; viewModel.pushOverlay(ActiveOverlay.Settings) },
                    )
                }
            }
        }
    }
}

@Composable
private fun RecentlyDeletedBody(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    if (state.trashedNotes.isEmpty()) {
        EmptyCollectionView(
            icon = PhosphorIcons.Trash,
            title = "Recently deleted is empty",
            subtitle = "Notes you delete stay here for 30 days so you can restore them anytime.",
        )
        return
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 18.dp, end = 18.dp, top = 8.dp, bottom = 48.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Text(
                text = "Notes here can be restored or deleted permanently.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
        }
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = ext.paper,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    state.trashedNotes.forEachIndexed { idx, trashed ->
                        if (idx > 0) GroupedCardDivider(startIndent = 52.dp)
                        PrototypeChoiceRow(
                            title = trashed.title,
                            subtitle = trashed.snippet.ifBlank { trashed.originalRelativePath },
                            value = formatRowTimestamp(trashed.trashedAt),
                            icon = PhosphorIcons.Trash,
                            iconTint = ext.textSecondary,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.TrashInspect(trashed.id)) },
                        )
                    }
                }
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
    isSplit: Boolean,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val focusNote = snapshot.noteById(focusNoteId) ?: return
    val neighborhood = remember(snapshot, focusNoteId) { NeighborhoodBuilder.build(focusNote, snapshot.notes) }

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconButton(onClick = { viewModel.selectScope(CollectionScope.Inbox) }, modifier = Modifier.size(44.dp)) {
                Icon(PhosphorIcons.ArrowLeft, contentDescription = "Exit neighborhood", tint = ext.textSecondary, modifier = Modifier.size(21.dp))
            }
            Column(modifier = Modifier.weight(1f)) {
                Text("NEIGHBORHOOD", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(focusNote.title, style = MaterialTheme.typography.titleLarge, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            TextButton(onClick = { viewModel.openNote(focusNote.id) }) { Text("Open focus") }
        }

        if (neighborhood.groups.isEmpty()) {
            EmptyCollectionView(
                icon = PhosphorIcons.ShareNetwork,
                title = "No linked notes yet",
                subtitle = "Links, relationships, and backlinks for ${focusNote.title} will appear here.",
            )
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 80.dp),
            ) {
                neighborhood.groups.forEachIndexed { grpIdx, group ->
                    item(key = "nh:${group.id}") {
                        DateGroupHeading(text = "${group.label} · ${group.notes.size}", isFirst = grpIdx == 0, isSplit = isSplit)
                    }
                    items(group.notes.size, key = { i -> "nhi:${group.id}:${group.notes[i].id}" }) { idx ->
                        val note = group.notes[idx]
                        NoteRowCard(
                            note = note,
                            chips = emptyList(),
                            isActive = isSplit && note.id == state.editor.noteId,
                            isBulkSelected = false,
                            isBulkMode = true,
                            isPendingSync = note.relativePath in state.syncRecord.pendingPaths,
                            isInboxScope = false,
                            previewLines = state.settings.previewLines,
                            showThumbnail = state.settings.showThumbnails,
                            vaultRoot = vaultRoot,
                            isSplitLayout = isSplit,
                            showTopDivider = idx > 0,
                            onOpen = { viewModel.openNote(note.id) },
                            onLongPress = {},
                            onSwipeStar = {},
                            onSwipePrimary = {},
                        )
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
    vaultRoot: File?,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val scope = rememberCoroutineScope()
    val effectivePresentation = remember(initialPresentation) {
        if (initialPresentation.groupBy.equals("status", ignoreCase = true) && initialPresentation.columnOrder.isEmpty()) {
            initialPresentation.copy(
                columnOrder = listOf("Draft", "In progress", "Done"),
                showEmptyColumns = true,
            )
        } else {
            initialPresentation.copy(showEmptyColumns = true)
        }
    }

    val columns = remember(notes, effectivePresentation) {
        buildPrototypeKanbanColumns(notes, effectivePresentation)
    }

    var moveCardTarget by remember { mutableStateOf<Note?>(null) }

    Box(modifier = Modifier.fillMaxSize()) {
        if (columns.isEmpty()) {
            EmptyCollectionView(
                icon = PhosphorIcons.Columns,
                title = "No board columns",
                subtitle = "Create a note to populate this board.",
                actionLabel = "New note",
                onAction = { viewModel.createNewNote() },
            )
        } else if (isTabletWidth) {
            val useEqualWidth = columns.size <= 4
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .then(if (useEqualWidth) Modifier else Modifier.horizontalScroll(rememberScrollState()))
                    .padding(start = 16.dp, end = 16.dp, top = 10.dp, bottom = 28.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                columns.forEach { col ->
                    KanbanColumnPanel(
                        column = col,
                        showHeader = true,
                        vaultRoot = vaultRoot,
                        onOpenNote = { viewModel.openNote(it.id) },
                        onMoveCard = { moveCardTarget = it },
                        onAddCard = {
                            val typeName = (state.activeScope as? CollectionScope.TypeScope)?.typeName ?: "Note"
                            val statusVal = if (effectivePresentation.groupBy.equals("status", true) && col.value.isNotEmpty()) col.value else null
                            viewModel.createNewNote(explicitDefaults = CreateNoteDefaults(type = typeName, status = statusVal))
                        },
                        modifier = (if (useEqualWidth) Modifier.weight(1f) else Modifier.width(292.dp)).fillMaxHeight(),
                    )
                }
            }
        } else {
            val pagerState = rememberPagerState(
                initialPage = state.selectedPhoneBoardColumn.coerceIn(0, (columns.size - 1).coerceAtLeast(0)),
                pageCount = { columns.size },
            )
            LaunchedEffect(pagerState.currentPage) {
                if (pagerState.currentPage != state.selectedPhoneBoardColumn) {
                    viewModel.setSelectedPhoneBoardColumn(pagerState.currentPage)
                }
            }

            Column(modifier = Modifier.fillMaxSize()) {
                // Sticky phone status tab bar matching `.board-tabs` in `design.css`
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 15.dp)
                        .background(ext.tile),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    columns.forEachIndexed { idx, col ->
                        val active = pagerState.currentPage == idx
                        Box(
                            modifier = Modifier
                                .weight(if (idx == 1) 1.35f else 1f)
                                .height(46.dp)
                                .clickable {
                                    viewModel.setSelectedPhoneBoardColumn(idx)
                                    scope.launch { pagerState.animateScrollToPage(idx) }
                                },
                        ) {
                            Row(
                                modifier = Modifier.align(Alignment.Center),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Text(
                                    text = col.displayTitle,
                                    style = MaterialTheme.typography.labelLarge.copy(
                                        fontSize = 14.sp,
                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                    ),
                                    color = if (active) MaterialTheme.colorScheme.primary else ext.textSecondary,
                                    maxLines = 1,
                                )
                                Text(
                                    text = col.notes.size.toString(),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (active) MaterialTheme.colorScheme.primary else ext.textFaint,
                                )
                            }
                            if (active) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.BottomCenter)
                                        .fillMaxWidth(0.8f)
                                        .height(3.dp)
                                        .clip(RoundedCornerShape(topStart = 3.dp, topEnd = 3.dp))
                                        .background(MaterialTheme.colorScheme.primary),
                                )
                            }
                        }
                    }
                }
                HorizontalDivider(
                    thickness = 1.dp,
                    color = ext.line,
                    modifier = Modifier.padding(horizontal = 15.dp),
                )

                HorizontalPager(
                    state = pagerState,
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
                    pageSpacing = 14.dp,
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                ) { page ->
                    val col = columns[page]
                    KanbanColumnPanel(
                        column = col,
                        showHeader = false,
                        vaultRoot = vaultRoot,
                        onOpenNote = { viewModel.openNote(it.id) },
                        onMoveCard = { moveCardTarget = it },
                        onAddCard = {
                            val typeName = (state.activeScope as? CollectionScope.TypeScope)?.typeName ?: "Note"
                            val statusVal = if (effectivePresentation.groupBy.equals("status", true) && col.value.isNotEmpty()) col.value else null
                            viewModel.createNewNote(explicitDefaults = CreateNoteDefaults(type = typeName, status = statusVal))
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }

        // Prototype "Move to" bottom sheet for non-drag Kanban moves
        moveCardTarget?.let { card ->
            PrototypeModalHost(
                onDismiss = { moveCardTarget = null },
                fullHeight = false,
            ) {
                PrototypeChromeBar(
                    title = "Move to",
                    onClose = { moveCardTarget = null },
                )
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 14.dp, end = 14.dp, bottom = 22.dp),
                ) {
                    GroupedCardContainer {
                        columns.forEachIndexed { idx, targetCol ->
                            if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                            val isCurrent = card.status.equals(targetCol.value, ignoreCase = true) ||
                                (card.status.isBlank() && targetCol.value.equals("Draft", ignoreCase = true))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 52.dp)
                                    .clickable {
                                        viewModel.applyWorkspaceEdit(
                                            WorkspaceEdit.UpdateProperty(
                                                card.id,
                                                effectivePresentation.groupBy,
                                                PropertyValue.Text(targetCol.value),
                                            ),
                                            "Moved to ${targetCol.displayTitle}",
                                        )
                                        moveCardTarget = null
                                    }
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                StatusIndicatorIcon(status = targetCol.value, size = 20.dp)
                                Text(
                                    text = targetCol.displayTitle,
                                    style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.Medium),
                                    color = ext.textHeading,
                                    modifier = Modifier.weight(1f),
                                )
                                if (isCurrent) {
                                    Icon(
                                        imageVector = PhosphorIcons.Check,
                                        contentDescription = "Current",
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(18.dp),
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

@Composable
private fun KanbanColumnPanel(
    column: KanbanColumn,
    showHeader: Boolean,
    vaultRoot: File?,
    onOpenNote: (Note) -> Unit,
    onMoveCard: (Note) -> Unit,
    onAddCard: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(18.dp),
        color = ext.paper,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(9.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (showHeader) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 6.dp, end = 2.dp, top = 2.dp)
                        .semantics { heading() },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StatusIndicatorIcon(status = column.value, size = 18.dp)
                    Text(
                        text = column.displayTitle,
                        style = MaterialTheme.typography.titleMedium.copy(fontSize = 14.5.sp),
                        color = ext.textHeading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = column.notes.size.toString(),
                        style = MaterialTheme.typography.labelMedium,
                        color = ext.textFaint,
                    )
                    Spacer(Modifier.weight(1f))
                    IconButton(onClick = onAddCard, modifier = Modifier.size(36.dp)) {
                        Icon(
                            imageVector = PhosphorIcons.Plus,
                            contentDescription = "Add a note to ${column.displayTitle}",
                            tint = ext.textSecondary,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
            }

            if (column.notes.isEmpty()) {
                val dashColor = ext.outline.copy(alpha = 0.85f)
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(60.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .drawBehind {
                            val stroke = Stroke(
                                width = 1.dp.toPx(),
                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 10f), 0f),
                            )
                            drawRoundRect(
                                color = dashColor,
                                cornerRadius = CornerRadius(12.dp.toPx(), 12.dp.toPx()),
                                style = stroke,
                            )
                        }
                        .clickable(onClick = onAddCard),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "Add a note",
                        style = MaterialTheme.typography.bodyMedium,
                        color = ext.textSecondary,
                    )
                }
            } else {
                LazyColumn(
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(bottom = 72.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    items(column.notes, key = { it.id }) { note ->
                        KanbanNoteCard(
                            note = note,
                            vaultRoot = vaultRoot,
                            onOpen = { onOpenNote(note) },
                            onMove = { onMoveCard(note) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun KanbanNoteCard(
    note: Note,
    vaultRoot: File?,
    onOpen: () -> Unit,
    onMove: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val hasThumb = !note.thumbnailPath.isNullOrBlank()

    Surface(
        shape = RoundedCornerShape(13.dp),
        color = ext.tile,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onOpen),
    ) {
        Box(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (hasThumb) {
                    NoteThumbnailPreview(
                        thumbnailPath = note.thumbnailPath,
                        noteFolderPath = note.folderPath,
                        vaultRoot = vaultRoot,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(126.dp)
                            .clip(RoundedCornerShape(9.dp)),
                    )
                    Spacer(Modifier.height(2.dp))
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(end = 30.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = TolariaIcons.forIconOrType(note.icon, note.type),
                        contentDescription = null,
                        tint = ext.toneInk(note.typeTone),
                        modifier = Modifier.size(16.dp),
                    )
                    Text(
                        text = note.type,
                        style = MaterialTheme.typography.labelMedium.copy(fontSize = 13.sp),
                        color = ext.textSecondary,
                        maxLines = 1,
                    )
                }
                Text(
                    text = note.title,
                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.5.sp),
                    color = ext.textHeading,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                if (note.snippet.isNotBlank()) {
                    Text(
                        text = note.snippet,
                        style = MaterialTheme.typography.bodyMedium,
                        color = ext.textSecondary,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            // Top-right non-drag Move button (matches `.board-card > .t-icon` in `board.png`)
            Surface(
                onClick = onMove,
                shape = CircleShape,
                color = ext.tile.copy(alpha = 0.92f),
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(if (hasThumb) 16.dp else 4.dp)
                    .size(36.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = PhosphorIcons.DotsVertical,
                        contentDescription = "Move ${note.title}",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }
    }
}

private fun buildPrototypeKanbanColumns(notes: List<Note>, presentation: KanbanPresentation): List<KanbanColumn> {
    if (!presentation.groupBy.equals("status", ignoreCase = true)) {
        return KanbanEngine.buildColumns(notes, presentation)
    }
    val buckets = linkedMapOf<String, MutableList<Note>>(
        "Draft" to mutableListOf(),
        "In progress" to mutableListOf(),
        "Done" to mutableListOf(),
    )
    notes.forEach { n ->
        val rawStatus = n.status.trim()
        val key = when {
            rawStatus.isEmpty() || rawStatus.equals("draft", true) || rawStatus.equals("planned", true) -> "Draft"
            rawStatus.equals("in progress", true) || rawStatus.equals("active", true) -> "In progress"
            rawStatus.equals("done", true) || rawStatus.equals("completed", true) -> "Done"
            else -> rawStatus
        }
        buckets.getOrPut(key) { mutableListOf() }.add(n)
    }
    return buckets.map { (k, list) ->
        KanbanColumn(value = k, displayTitle = k, notes = list, isCollapsed = false)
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
                chip == "tasks" -> {
                    val (done, total) = TaskCheckboxEditor.progressFor(note.rawContent)
                    total > 0 && done < total
                }
                chip.startsWith("type:") -> NoteLibraryEngine.canonicalTypeMatches(note.type, chip.removePrefix("type:"))
                chip.startsWith("folder:") -> {
                    val target = chip.removePrefix("folder:")
                    note.folderPath.equals(target, ignoreCase = true) || note.folderPath.startsWith("$target/", ignoreCase = true)
                }
                else -> true
            }
        }
    }
}

private fun resolveDisplayFieldsForScope(scope: CollectionScope, snapshot: WorkspaceSnapshot?): List<String> {
    if (snapshot == null) return emptyList()
    return when (scope) {
        CollectionScope.Inbox -> snapshot.vaultConfig.inbox?.noteListProperties ?: emptyList()
        CollectionScope.AllNotes -> snapshot.vaultConfig.allNotes?.noteListProperties ?: emptyList()
        CollectionScope.Favorites -> emptyList()
        CollectionScope.Archive -> emptyList()
        CollectionScope.Trash -> emptyList()
        is CollectionScope.TypeScope -> snapshot.typeDefinitions[scope.typeName]?.listPropertiesDisplay.orEmpty()
        is CollectionScope.FolderScope -> emptyList()
        is CollectionScope.SavedViewScope -> snapshot.views.firstOrNull { it.id == scope.viewId }?.definition?.listPropertiesDisplay.orEmpty()
        is CollectionScope.NeighborhoodScope -> emptyList()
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

    val buckets = linkedMapOf<String, MutableList<Note>>()
    notes.forEach { n ->
        val ts = n.modifiedAt ?: 0L
        val key = when {
            ts >= startOfToday -> "Today"
            ts >= startOfYesterday -> "Yesterday"
            else -> "Earlier"
        }
        buckets.getOrPut(key) { mutableListOf() }.add(n)
    }
    return buckets.map { (k, v) -> DayGroup(k, v) }
}
