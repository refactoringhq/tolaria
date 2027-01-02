package md.tolaria.android.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.PredictiveBackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import kotlinx.coroutines.CancellationException
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.KanbanEngine
import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.model.Note
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.SyncStatusIconButton
import md.tolaria.android.ui.components.VaultAvatarBadge
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.drawer.NavigationDrawerContent
import md.tolaria.android.ui.editor.NoteEditorPane
import md.tolaria.android.ui.list.NoteListPane
import md.tolaria.android.ui.overlays.WorkspaceOverlayHost
import md.tolaria.android.ui.properties.PropertiesBottomSheet
import md.tolaria.android.ui.properties.PropertiesInspectorContent
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaTheme
import java.io.File

/**
 * Adaptive 4-tier responsive shell matching `design.css` & `workspace.js` pixel-for-pixel:
 * - Compact (<600dp or h<480dp): Modal Drawer + Single Pane + Phone FAB + Draggable Properties Dock
 * - Medium (600–839dp): 80dp Navigation Rail + Single Pane + 310dp Right Properties Dock
 * - Expanded Narrow (840–1129dp): 80dp Rail + Resizable List + Editor (Properties hides Rail/List)
 * - Expanded Wide (>=1130dp): 242dp Sidebar + Resizable List + Draggable Pill Divider + Editor + Focus Mode
 *   (and >=1160dp Properties trade-off: hides Sidebar, keeps Companion List with Hamburger + Editor + 310dp Dock)
 */
@Composable
fun TolariaAppRoot(
    viewModel: TolariaViewModel,
) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    var predictiveBackProgress by remember { mutableFloatStateOf(0f) }
    var predictiveBackEdge by remember { mutableIntStateOf(0) }

    val safFolderLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree(),
    ) { uri: Uri? ->
        if (uri != null) viewModel.importSafFolder(context, uri)
    }

    val attachmentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri != null) viewModel.importAttachmentUri(context, uri)
    }

    val markdownImportLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments(),
    ) { uris: List<Uri> ->
        if (uris.isNotEmpty()) {
            viewModel.prepareMarkdownImportFromUris(context, uris)
        }
    }

    LaunchedEffect(state.snackbar?.id) {
        val fb = state.snackbar ?: return@LaunchedEffect
        val result = snackbarHostState.showSnackbar(
            message = fb.message,
            actionLabel = fb.actionLabel,
            duration = SnackbarDuration.Short,
        )
        if (result == SnackbarResult.ActionPerformed) fb.onAction?.invoke()
        viewModel.clearSnackbar()
    }

    val shouldInterceptBack = state.overlay != ActiveOverlay.None ||
        state.drawerOpen ||
        state.inspectorOpen ||
        state.focusMode ||
        state.isBulkSelecting ||
        state.editor.findBarOpen ||
        state.editor.activeToolbarTray != null ||
        state.editor.isEditing ||
        state.phoneEditorOpen ||
        state.isSearching ||
        state.activeScope != CollectionScope.Inbox

    PredictiveBackHandler(enabled = shouldInterceptBack) { progressFlow ->
        try {
            progressFlow.collect { backEvent ->
                predictiveBackProgress = backEvent.progress
                predictiveBackEdge = backEvent.swipeEdge
            }
            predictiveBackProgress = 0f
            if (state.focusMode && state.overlay == ActiveOverlay.None) {
                viewModel.toggleFocusMode()
            } else {
                viewModel.handleAndroidBack()
            }
        } catch (_: CancellationException) {
            predictiveBackProgress = 0f
        }
    }

    TolariaTheme(
        themeMode = state.settings.theme,
        palette = state.settings.palette,
    ) {
        val ext = LocalTolariaColors.current

        Surface(
            modifier = Modifier.fillMaxSize(),
            color = ext.tile,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .onPreviewKeyEvent { ev -> handleHardwareShortcut(ev, state, viewModel) },
            ) {
                when {
                    state.isLoading && state.snapshot == null -> {
                        Box(modifier = Modifier.fillMaxSize().background(ext.paper), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                CircularProgressIndicator()
                                Spacer(Modifier.height(12.dp))
                                Text("Opening Tolaria…", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                            }
                        }
                    }

                    state.startupError != null && state.snapshot == null -> {
                        Box(modifier = Modifier.fillMaxSize().background(ext.paper).padding(28.dp), contentAlignment = Alignment.Center) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("Vault recovery needed", style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
                                Spacer(Modifier.height(8.dp))
                                Text(state.startupError.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                                Spacer(Modifier.height(16.dp))
                                Button(onClick = { viewModel.initializeApp() }) { Text("Retry") }
                            }
                        }
                    }

                    else -> {
                        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
                            val widthDp = maxWidth.value.toInt()
                            val heightDp = maxHeight.value.toInt()
                            val isCompact = widthDp < 600 || heightDp < 480
                            val isMedium = !isCompact && widthDp < 840
                            val isExpanded = !isCompact && widthDp >= 840

                            when {
                                isCompact -> {
                                    CompactPhoneShell(
                                        state = state,
                                        viewModel = viewModel,
                                        widthDp = widthDp,
                                        predictiveBackProgress = if (state.overlay == ActiveOverlay.None) predictiveBackProgress else 0f,
                                        predictiveBackEdge = predictiveBackEdge,
                                        onAttachFile = { attachmentLauncher.launch(arrayOf("*/*")) },
                                        onExportPdf = { note -> exportNoteToPdf(context, note) },
                                        onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                                        onOpenExternalUrl = { url -> openExternalCustomTab(context, url) },
                                    )
                                }
                                isMedium -> {
                                    MediumPortraitTabletShell(
                                        state = state,
                                        viewModel = viewModel,
                                        widthDp = widthDp,
                                        onAttachFile = { attachmentLauncher.launch(arrayOf("*/*")) },
                                        onExportPdf = { note -> exportNoteToPdf(context, note) },
                                        onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                                        onOpenExternalUrl = { url -> openExternalCustomTab(context, url) },
                                    )
                                }
                                isExpanded -> {
                                    ExpandedTabletShell(
                                        state = state,
                                        viewModel = viewModel,
                                        widthDp = widthDp,
                                        onAttachFile = { attachmentLauncher.launch(arrayOf("*/*")) },
                                        onExportPdf = { note -> exportNoteToPdf(context, note) },
                                        onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                                        onOpenExternalUrl = { url -> openExternalCustomTab(context, url) },
                                    )
                                }
                            }
                        }
                    }
                }

                // Modals, Sheets & Full-Screen Overlays
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .then(
                            if (state.overlay != ActiveOverlay.None && predictiveBackProgress > 0f) {
                                val scale = 1f - 0.05f * predictiveBackProgress
                                Modifier
                                    .graphicsLayer {
                                        scaleX = scale
                                        scaleY = scale
                                        translationX = (if (predictiveBackEdge == 0) 1f else -1f) * 24f * predictiveBackProgress
                                    }
                                    .clip(RoundedCornerShape((24f * predictiveBackProgress).dp))
                            } else Modifier,
                        ),
                ) {
                    WorkspaceOverlayHost(
                        state = state,
                        viewModel = viewModel,
                        onPickSafFolder = { safFolderLauncher.launch(null) },
                        onOpenBrowserUrl = { url -> openExternalCustomTab(context, url) },
                        onPickMarkdownFiles = {
                            markdownImportLauncher.launch(arrayOf("text/markdown", "text/plain", "*/*"))
                        },
                        onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                        onExportPdf = { note -> exportNoteToPdf(context, note) },
                        onExportVaultZip = {
                            viewModel.exportActiveVaultZip(context) { zipFile ->
                                shareGenericFile(context, zipFile, "application/zip", "Export vault")
                            }
                        },
                    )
                }

                SnackbarHost(
                    hostState = snackbarHostState,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(bottom = 16.dp),
                )
            }
        }
    }
}

@Composable
private fun CompactPhoneShell(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    widthDp: Int,
    predictiveBackProgress: Float,
    predictiveBackEdge: Int,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
) {
    val drawerState = rememberDrawerState(if (state.drawerOpen) DrawerValue.Open else DrawerValue.Closed)
    val drawerWidth = (widthDp * 0.88f).coerceAtMost(327f).dp

    LaunchedEffect(state.drawerOpen) {
        if (state.drawerOpen && drawerState.isClosed) drawerState.open()
        else if (!state.drawerOpen && drawerState.isOpen) drawerState.close()
    }
    LaunchedEffect(drawerState.currentValue) {
        val isOpen = drawerState.currentValue == DrawerValue.Open
        if (isOpen != state.drawerOpen) viewModel.setDrawerOpen(isOpen)
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = !state.phoneEditorOpen && !state.isBulkSelecting,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.width(drawerWidth),
                drawerContainerColor = LocalTolariaColors.current.panel,
                drawerShape = RoundedCornerShape(topEnd = 29.dp, bottomEnd = 29.dp),
            ) {
                NavigationDrawerContent(
                    state = state,
                    viewModel = viewModel,
                    isModalDrawer = true,
                )
            }
        },
    ) {
        AnimatedContent(
            targetState = state.phoneEditorOpen,
            transitionSpec = {
                if (targetState) {
                    (slideInHorizontally(animationSpec = tween(220, easing = FastOutSlowInEasing)) { it / 4 } + fadeIn(tween(180)))
                        .togetherWith(slideOutHorizontally(animationSpec = tween(220, easing = FastOutSlowInEasing)) { -it / 6 } + fadeOut(tween(150)))
                } else {
                    (slideInHorizontally(animationSpec = tween(220, easing = FastOutSlowInEasing)) { -it / 6 } + fadeIn(tween(180)))
                        .togetherWith(slideOutHorizontally(animationSpec = tween(220, easing = FastOutSlowInEasing)) { it / 4 } + fadeOut(tween(150)))
                }
            },
            label = "phoneListEditorTransition",
        ) { editorOpen ->
            if (editorOpen) {
                val backModifier = if (predictiveBackProgress > 0f) {
                    val scale = 1f - 0.06f * predictiveBackProgress
                    Modifier
                        .graphicsLayer {
                            scaleX = scale
                            scaleY = scale
                            translationX = (if (predictiveBackEdge == 0) 1f else -1f) * 32f * predictiveBackProgress
                        }
                        .clip(RoundedCornerShape((28f * predictiveBackProgress).dp))
                } else Modifier

                NoteEditorPane(
                    state = state,
                    viewModel = viewModel,
                    showBackButton = true,
                    isTablet = false,
                    windowWidthDp = widthDp,
                    onAttachFile = onAttachFile,
                    onExportPdf = onExportPdf,
                    onShareNote = onShareNote,
                    onOpenExternalUrl = onOpenExternalUrl,
                    modifier = backModifier,
                )
            } else {
                NoteListPane(
                    state = state,
                    viewModel = viewModel,
                    showDrawerButton = true,
                    isTabletWidth = false,
                    isSplitCompanion = false,
                )
            }
        }
    }

    if (state.inspectorOpen) {
        PropertiesBottomSheet(
            state = state,
            viewModel = viewModel,
            onDismiss = { viewModel.toggleInspector(widthDp) },
        )
    }
}

@Composable
private fun MediumPortraitTabletShell(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    widthDp: Int,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val drawerState = rememberDrawerState(if (state.drawerOpen) DrawerValue.Open else DrawerValue.Closed)
    LaunchedEffect(state.drawerOpen) {
        if (state.drawerOpen && drawerState.isClosed) drawerState.open()
        else if (!state.drawerOpen && drawerState.isOpen) drawerState.close()
    }
    LaunchedEffect(drawerState.currentValue) {
        val isOpen = drawerState.currentValue == DrawerValue.Open
        if (isOpen != state.drawerOpen) viewModel.setDrawerOpen(isOpen)
    }

    val overlayProperties = widthDp <= 698

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = !state.phoneEditorOpen && !state.isBulkSelecting,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.width(304.dp),
                drawerContainerColor = ext.panel,
                drawerShape = RoundedCornerShape(topEnd = 29.dp, bottomEnd = 29.dp),
            ) {
                NavigationDrawerContent(
                    state = state,
                    viewModel = viewModel,
                    isModalDrawer = true,
                )
            }
        },
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Row(modifier = Modifier.fillMaxSize()) {
                val showRail = !(state.inspectorOpen && !overlayProperties)
                AnimatedVisibility(
                    visible = showRail,
                    enter = expandHorizontally(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
                    exit = shrinkHorizontally(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                ) {
                    PrototypeNavigationRail(
                        state = state,
                        viewModel = viewModel,
                        onOpenMenu = { viewModel.setDrawerOpen(true) },
                    )
                }

                Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    if (state.phoneEditorOpen) {
                        NoteEditorPane(
                            state = state,
                            viewModel = viewModel,
                            showBackButton = true,
                            isTablet = true,
                            windowWidthDp = widthDp,
                            onAttachFile = onAttachFile,
                            onExportPdf = onExportPdf,
                            onShareNote = onShareNote,
                            onOpenExternalUrl = onOpenExternalUrl,
                        )
                    } else {
                        NoteListPane(
                            state = state,
                            viewModel = viewModel,
                            showDrawerButton = false,
                            isTabletWidth = true,
                            isSplitCompanion = false,
                        )
                    }
                }

                if (state.inspectorOpen && !overlayProperties) {
                    Row(modifier = Modifier.fillMaxHeight()) {
                        VerticalDivider(color = ext.line)
                        PropertiesInspectorContent(
                            state = state,
                            viewModel = viewModel,
                            onClose = { viewModel.toggleInspector(widthDp) },
                            modifier = Modifier.width(310.dp).fillMaxHeight(),
                        )
                    }
                }
            }

            if (state.inspectorOpen && overlayProperties) {
                Surface(
                    modifier = Modifier
                        .align(Alignment.CenterEnd)
                        .width(310.dp)
                        .fillMaxHeight()
                        .shadow(18.dp),
                    color = ext.paper,
                ) {
                    Row(modifier = Modifier.fillMaxSize()) {
                        VerticalDivider(color = ext.line)
                        PropertiesInspectorContent(
                            state = state,
                            viewModel = viewModel,
                            onClose = { viewModel.toggleInspector(widthDp) },
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ExpandedTabletShell(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    widthDp: Int,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val density = LocalDensity.current
    val drawerState = rememberDrawerState(if (state.drawerOpen) DrawerValue.Open else DrawerValue.Closed)
    LaunchedEffect(state.drawerOpen) {
        if (state.drawerOpen && drawerState.isClosed) drawerState.open()
        else if (!state.drawerOpen && drawerState.isOpen) drawerState.close()
    }
    LaunchedEffect(drawerState.currentValue) {
        val isOpen = drawerState.currentValue == DrawerValue.Open
        if (isOpen != state.drawerOpen) viewModel.setDrawerOpen(isOpen)
    }

    val kanbanPresentation = remember(state.snapshot, state.activeScope) {
        state.snapshot?.let { KanbanEngine.presentationForScope(it, state.activeScope) }
    }
    val isBoardActive = state.activeScope != CollectionScope.Trash &&
        state.activeScope !is CollectionScope.NeighborhoodScope &&
        !state.isSearching &&
        (state.forceKanban ?: (kanbanPresentation != null))

    val isWideExpanded = widthDp >= 1130
    val keepListWithInspector = widthDp >= 1160

    val showSidebar = !state.focusMode &&
        isWideExpanded &&
        state.tabletPaneMode == TabletPaneMode.ALL_PANES &&
        !state.inspectorOpen

    val showRail = !state.focusMode &&
        !showSidebar &&
        !(state.inspectorOpen && !keepListWithInspector) &&
        !(state.inspectorOpen && keepListWithInspector)

    val showList = !state.focusMode &&
        state.tabletPaneMode != TabletPaneMode.EDITOR_ONLY &&
        (!state.inspectorOpen || keepListWithInspector)

    val showMenuInListSearch = state.inspectorOpen && keepListWithInspector
    val defaultListWidth = (widthDp * 0.305f).coerceIn(314f, 366f)
    val effectiveListWidth = (state.tabletListWidthDp ?: defaultListWidth).coerceIn(314f, 490f)

    ModalNavigationDrawer(
        drawerState = drawerState,
        gesturesEnabled = !showSidebar,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.width(304.dp),
                drawerContainerColor = ext.panel,
                drawerShape = RoundedCornerShape(topEnd = 29.dp, bottomEnd = 29.dp),
            ) {
                NavigationDrawerContent(
                    state = state,
                    viewModel = viewModel,
                    isModalDrawer = true,
                )
            }
        },
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Row(modifier = Modifier.fillMaxSize()) {
                // 242dp Permanent Sidebar on Wide Expanded (>=1130dp)
                AnimatedVisibility(
                    visible = showSidebar,
                    enter = expandHorizontally(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
                    exit = shrinkHorizontally(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                ) {
                    NavigationDrawerContent(
                        state = state,
                        viewModel = viewModel,
                        isModalDrawer = false,
                        modifier = Modifier.width(242.dp).fillMaxHeight(),
                    )
                }

                // 80dp Navigation Rail when collapsed or Narrow Expanded (840-1129dp)
                AnimatedVisibility(
                    visible = showRail,
                    enter = expandHorizontally(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
                    exit = shrinkHorizontally(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                ) {
                    PrototypeNavigationRail(
                        state = state,
                        viewModel = viewModel,
                        onOpenMenu = {
                            if (isWideExpanded) {
                                viewModel.setTabletPaneMode(TabletPaneMode.ALL_PANES)
                            } else {
                                viewModel.setDrawerOpen(true)
                            }
                        },
                    )
                }

                if (isBoardActive && !state.focusMode) {
                    // Kanban board takes full remaining width matching `board.png`
                    NoteListPane(
                        state = state,
                        viewModel = viewModel,
                        showDrawerButton = showMenuInListSearch,
                        isTabletWidth = true,
                        isSplitCompanion = false,
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    )
                } else {
                    // Companion Resizable Note List Pane
                    AnimatedVisibility(
                        visible = showList,
                        enter = expandHorizontally(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
                        exit = shrinkHorizontally(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                    ) {
                        Row(modifier = Modifier.fillMaxHeight()) {
                            NoteListPane(
                                state = state,
                                viewModel = viewModel,
                                showDrawerButton = showMenuInListSearch,
                                isTabletWidth = true,
                                isSplitCompanion = true,
                                modifier = Modifier.width(effectiveListWidth.dp).fillMaxHeight(),
                            )
                            VerticalDivider(color = ext.line)
                        }
                    }

                    // Live Editor Pane
                    NoteEditorPane(
                        state = state,
                        viewModel = viewModel,
                        showBackButton = state.selectedNote != null,
                        isTablet = true,
                        windowWidthDp = widthDp,
                        onAttachFile = onAttachFile,
                        onExportPdf = onExportPdf,
                        onShareNote = onShareNote,
                        onOpenExternalUrl = onOpenExternalUrl,
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    )

                    // Trailing 310dp Properties Dock
                    AnimatedVisibility(
                        visible = state.inspectorOpen,
                        enter = expandHorizontally(spring(dampingRatio = 0.85f, stiffness = 420f)) + fadeIn(),
                        exit = shrinkHorizontally(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
                    ) {
                        Row(modifier = Modifier.fillMaxHeight()) {
                            VerticalDivider(color = ext.line)
                            PropertiesInspectorContent(
                                state = state,
                                viewModel = viewModel,
                                onClose = { viewModel.toggleInspector(widthDp) },
                                modifier = Modifier.width(310.dp).fillMaxHeight(),
                            )
                        }
                    }
                }
            }

            // Draggable 4×42dp vertical pill divider between Note List & Editor (matching `top-tab.png` & `.list-divider`)
            val showResizeHandle = showList && !isBoardActive && !state.inspectorOpen && !state.focusMode
            if (showResizeHandle) {
                val leftPaneWidthDp = when {
                    showSidebar -> 242f
                    showRail -> 80f
                    else -> 0f
                }
                val edgeXDp = leftPaneWidthDp + effectiveListWidth
                var isDragging by remember { mutableStateOf(false) }

                Box(
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .offset(x = (edgeXDp - 16f).dp)
                        .size(width = 32.dp, height = 76.dp)
                        .pointerInput(Unit) {
                            detectTapGestures(onDoubleTap = { viewModel.setTabletListWidthDp(null) })
                        }
                        .draggable(
                            orientation = Orientation.Horizontal,
                            state = rememberDraggableState { deltaPx ->
                                val deltaDp = with(density) { deltaPx.toDp().value }
                                viewModel.setTabletListWidthDp((effectiveListWidth + deltaDp).coerceIn(314f, 490f))
                            },
                            onDragStarted = { isDragging = true },
                            onDragStopped = { isDragging = false },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(width = if (isDragging) 6.dp else 4.dp, height = 42.dp)
                            .clip(CircleShape)
                            .background(
                                if (isDragging) MaterialTheme.colorScheme.primary
                                else ext.outline.copy(alpha = 0.64f),
                            ),
                    )
                }
            }
        }
    }
}

/**
 * Pixel-perfect 80dp Navigation Rail matching `top-port.png` and `.library.rail` in `design.css`.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PrototypeNavigationRail(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onOpenMenu: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val haptics = LocalHapticFeedback.current
    val activeVault = state.catalog.activeSummary()
    val vaultIndex = state.catalog.allEntries().indexOfFirst { it.isActive }.coerceAtLeast(0)
    val fabInteraction = remember { MutableInteractionSource() }

    Column(
        modifier = Modifier
            .width(80.dp)
            .fillMaxHeight()
            .background(ext.paper)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        IconButton(onClick = onOpenMenu, modifier = Modifier.size(48.dp)) {
            Icon(
                imageVector = PhosphorIcons.Menu,
                contentDescription = "Open navigation",
                tint = ext.textSecondary,
                modifier = Modifier.size(21.dp),
            )
        }

        // Circular 56dp Blue Compose FAB (tap = new note, long-press = templates)
        Surface(
            modifier = Modifier
                .padding(top = 2.dp, bottom = 10.dp)
                .size(56.dp)
                .expressivePressScale(fabInteraction, pressedScale = 0.91f)
                .shadow(6.dp, CircleShape, ambientColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.3f))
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
                    modifier = Modifier.size(24.dp),
                )
            }
        }

        RailPillButton(
            icon = PhosphorIcons.Tray,
            label = "Inbox",
            selected = state.activeScope == CollectionScope.Inbox,
            onClick = { viewModel.selectScope(CollectionScope.Inbox) },
        )
        RailPillButton(
            icon = PhosphorIcons.Stack,
            label = "All Notes",
            selected = state.activeScope == CollectionScope.AllNotes,
            onClick = { viewModel.selectScope(CollectionScope.AllNotes) },
        )
        RailPillButton(
            icon = PhosphorIcons.Star,
            label = "Favorites",
            selected = state.activeScope == CollectionScope.Favorites,
            onClick = { viewModel.selectScope(CollectionScope.Favorites) },
        )
        RailPillButton(
            icon = PhosphorIcons.Archive,
            label = "Archive",
            selected = state.activeScope == CollectionScope.Archive,
            onClick = { viewModel.selectScope(CollectionScope.Archive) },
        )

        Spacer(Modifier.weight(1f))

        IconButton(
            onClick = { viewModel.pushOverlay(ActiveOverlay.CommandPalette) },
            modifier = Modifier.size(44.dp),
        ) {
            Icon(PhosphorIcons.Command, contentDescription = "Command palette", tint = ext.textSecondary, modifier = Modifier.size(20.dp))
        }
        SyncStatusIconButton(
            isGit = activeVault?.isGit == true,
            isSyncing = state.isSyncing,
            record = state.syncRecord,
            onClick = { viewModel.pushOverlay(ActiveOverlay.SyncStatus) },
        )
        IconButton(
            onClick = { viewModel.pushOverlay(ActiveOverlay.Settings) },
            modifier = Modifier.size(44.dp),
        ) {
            Icon(PhosphorIcons.Gear, contentDescription = "Settings", tint = ext.textSecondary, modifier = Modifier.size(21.dp))
        }
        IconButton(
            onClick = { viewModel.pushOverlay(ActiveOverlay.VaultSwitcher) },
            modifier = Modifier
                .size(44.dp)
                .semantics { contentDescription = "Switch vault" },
        ) {
            VaultAvatarBadge(
                vaultName = activeVault?.label ?: "Tolaria",
                index = vaultIndex,
                size = 33.dp,
            )
        }
    }
}

@Composable
private fun RailPillButton(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val bg = if (selected) MaterialTheme.colorScheme.primaryContainer else Color.Transparent
    val fg = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textSecondary

    Box(
        modifier = Modifier
            .size(width = 58.dp, height = 48.dp)
            .clip(RoundedCornerShape(32.dp))
            .background(bg)
            .semantics {
                this.selected = selected
                contentDescription = label
            }
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = fg,
            modifier = Modifier.size(22.dp),
        )
    }
}

private fun handleHardwareShortcut(
    event: androidx.compose.ui.input.key.KeyEvent,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
): Boolean {
    if (event.type != KeyEventType.KeyDown) return false
    val mod = event.isCtrlPressed || event.isMetaPressed
    if (mod) {
        when (event.key) {
            Key.P, Key.K -> {
                viewModel.pushOverlay(ActiveOverlay.CommandPalette)
                return true
            }
            Key.N -> {
                viewModel.createNewNote()
                return true
            }
            Key.S -> {
                viewModel.executeCommand("note.save")
                return true
            }
            Key.F -> {
                viewModel.pushOverlay(ActiveOverlay.FindReplace)
                return true
            }
            Key.H -> {
                viewModel.pushOverlay(ActiveOverlay.FindReplace)
                return true
            }
            Key.Backslash -> {
                viewModel.toggleInspector()
                return true
            }
            Key.M -> if (event.isShiftPressed) {
                viewModel.setEditorMode(if (state.editor.mode == EditorViewMode.RAW) EditorViewMode.RICH else EditorViewMode.RAW)
                return true
            }
            Key.Z -> {
                if (event.isShiftPressed) viewModel.redoLastWorkspaceEdit() else viewModel.undoLastWorkspaceEdit()
                return true
            }
        }
    }
    if (event.isAltPressed) {
        when (event.key) {
            Key.DirectionLeft -> {
                viewModel.navigateBackInHistory()
                return true
            }
            Key.DirectionRight -> {
                viewModel.navigateForwardInHistory()
                return true
            }
        }
    }
    return false
}

private fun openExternalCustomTab(context: Context, url: String) {
    runCatching {
        CustomTabsIntent.Builder().build().launchUrl(context, Uri.parse(url))
    }.onFailure {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}

private fun exportNoteToPdf(context: Context, note: Note) {
    val body = md.tolaria.android.core.markdown.FrontmatterParser.parse(note.rawContent.orEmpty()).body
    val bodyHtml = "<h1>${note.title}</h1><pre>${body.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")}</pre>"
    val html = AttachmentManager.buildPdfExportHtml(note, bodyHtml)
    val webView = WebView(context)
    webView.webViewClient = object : WebViewClient() {
        override fun onPageFinished(view: WebView, url: String?) {
            val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager ?: return
            val adapter = view.createPrintDocumentAdapter(note.title.ifBlank { "Tolaria Note" })
            printManager.print("${note.title} — Tolaria", adapter, PrintAttributes.Builder().build())
        }
    }
    webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
}

private fun shareNoteFile(context: Context, vaultRoot: File?, note: Note) {
    val file = vaultRoot?.let { File(it, note.relativePath) }
    val intent = if (file != null && file.exists()) {
        runCatching {
            val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
            Intent(Intent.ACTION_SEND).apply {
                type = if (note.isMarkdown) "text/markdown" else "*/*"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, note.title)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }.getOrNull()
    } else null

    val fallback = intent ?: Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_SUBJECT, note.title)
        putExtra(Intent.EXTRA_TEXT, note.rawContent.orEmpty())
    }
    runCatching {
        context.startActivity(Intent.createChooser(fallback, "Share ${note.title}"))
    }
}

private fun shareGenericFile(context: Context, file: File, mimeType: String, chooserTitle: String) {
    runCatching {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, chooserTitle))
    }
}
