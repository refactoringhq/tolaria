package md.tolaria.android.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DrawerValue
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalDrawerSheet
import androidx.compose.material3.ModalNavigationDrawer
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.material3.VerticalDivider
import androidx.compose.material3.rememberDrawerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isMetaPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.model.Note
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.drawer.NavigationDrawerContent
import md.tolaria.android.ui.editor.NoteEditorPane
import md.tolaria.android.ui.list.NoteListPane
import md.tolaria.android.ui.overlays.WorkspaceOverlayHost
import md.tolaria.android.ui.properties.PropertiesBottomSheet
import md.tolaria.android.ui.properties.PropertiesInspectorContent
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.TolariaTheme
import java.io.File

/**
 * Adaptive root shell for Tolaria Android supporting Phone (<600dp), Medium (600–839dp),
 * and Tablet Expanded (>=840dp / 1120dp / 1250dp / 1510dp) layouts while keeping one live
 * Editor session across resize/orientation changes (L04–L13, L30, E07).
 */
@Composable
fun TolariaAppRoot(
    viewModel: TolariaViewModel,
) {
    val state by viewModel.uiState.collectAsState()
    val context = LocalContext.current
    val snackbarHostState = remember { SnackbarHostState() }

    // SAF folder picker launcher (V09)
    val safFolderLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree(),
    ) { uri: Uri? ->
        if (uri != null) viewModel.importSafFolder(context, uri)
    }

    // File attachment picker launcher (E16)
    val attachmentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri: Uri? ->
        if (uri != null) viewModel.importAttachmentUri(context, uri)
    }

    // Snackbar effect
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

    // Single-layer Android Back / Predictive Back handler (L08, L09, L15)
    val shouldInterceptBack = state.overlay != ActiveOverlay.None ||
        state.drawerOpen ||
        state.inspectorOpen ||
        state.isBulkSelecting ||
        state.editor.findBarOpen ||
        state.editor.activeToolbarTray != null ||
        state.editor.isEditing ||
        state.phoneEditorOpen ||
        state.isSearching ||
        state.activeScope != md.tolaria.android.core.library.CollectionScope.Inbox

    BackHandler(enabled = shouldInterceptBack) {
        viewModel.handleAndroidBack()
    }

    TolariaTheme(
        themeMode = state.settings.theme,
        palette = state.settings.palette,
    ) {
        val ext = LocalTolariaColors.current

        androidx.compose.material3.Surface(
            modifier = Modifier.fillMaxSize(),
            color = ext.paper,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .onPreviewKeyEvent { ev -> handleHardwareShortcut(ev, state, viewModel) },
        ) {
            when {
                state.isLoading && state.snapshot == null -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            CircularProgressIndicator()
                            Spacer(Modifier.height(12.dp))
                            Text("Opening Tolaria…", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                        }
                    }
                }

                state.startupError != null && state.snapshot == null -> {
                    Box(modifier = Modifier.fillMaxSize().padding(28.dp), contentAlignment = Alignment.Center) {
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
                        val isTablet = widthDp >= 840
                        val isMedium = widthDp in 600 until 840

                        if (isTablet) {
                            TabletAdaptiveShell(
                                state = state,
                                viewModel = viewModel,
                                widthDp = widthDp,
                                onAttachFile = { attachmentLauncher.launch(arrayOf("*/*")) },
                                onExportPdf = { note -> exportNoteToPdf(context, note) },
                                onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                            )
                        } else {
                            PhoneAndMediumShell(
                                state = state,
                                viewModel = viewModel,
                                widthDp = widthDp,
                                isMedium = isMedium,
                                onAttachFile = { attachmentLauncher.launch(arrayOf("*/*")) },
                                onExportPdf = { note -> exportNoteToPdf(context, note) },
                                onShareNote = { note -> shareNoteFile(context, viewModel.vaultRootForCurrent(), note) },
                            )
                        }
                    }
                }
            }

            // Modals, Sheets & Full-Screen Overlays
            WorkspaceOverlayHost(
                state = state,
                viewModel = viewModel,
                onPickSafFolder = { safFolderLauncher.launch(null) },
                onOpenBrowserUrl = { url -> openExternalCustomTab(context, url) },
            )

            // Material 3 Snackbar Host
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .padding(bottom = 16.dp),
            )
        }
        }
    }
}

@Composable
private fun PhoneAndMediumShell(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    widthDp: Int,
    isMedium: Boolean,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
) {
    val drawerState = rememberDrawerState(if (state.drawerOpen) DrawerValue.Open else DrawerValue.Closed)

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
                modifier = Modifier.width(316.dp),
                drawerContainerColor = LocalTolariaColors.current.panel,
            ) {
                NavigationDrawerContent(
                    state = state,
                    viewModel = viewModel,
                    isModalDrawer = true,
                )
            }
        },
    ) {
        if (isMedium && state.phoneEditorOpen) {
            // Medium width (600–839dp): split List + Editor
            Row(modifier = Modifier.fillMaxSize()) {
                NoteListPane(
                    state = state,
                    viewModel = viewModel,
                    showDrawerButton = true,
                    isTabletWidth = false,
                    modifier = Modifier.width(280.dp).fillMaxHeight(),
                )
                VerticalDivider(color = LocalTolariaColors.current.line)
                NoteEditorPane(
                    state = state,
                    viewModel = viewModel,
                    showBackButton = false,
                    isTablet = false,
                    windowWidthDp = widthDp,
                    onAttachFile = onAttachFile,
                    onExportPdf = onExportPdf,
                    onShareNote = onShareNote,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
            }
        } else if (state.phoneEditorOpen) {
            NoteEditorPane(
                state = state,
                viewModel = viewModel,
                showBackButton = true,
                isTablet = false,
                windowWidthDp = widthDp,
                onAttachFile = onAttachFile,
                onExportPdf = onExportPdf,
                onShareNote = onShareNote,
            )
        } else {
            NoteListPane(
                state = state,
                viewModel = viewModel,
                showDrawerButton = true,
                isTabletWidth = false,
            )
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
private fun TabletAdaptiveShell(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    widthDp: Int,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val showSidebar = state.tabletPaneMode == TabletPaneMode.ALL_PANES
    val showList = state.tabletPaneMode != TabletPaneMode.EDITOR_ONLY
    val listWidth = if (widthDp >= 1250) 356.dp else 312.dp
    val sidebarWidth = if (widthDp >= 1510) 290.dp else 264.dp

    Row(modifier = Modifier.fillMaxSize()) {
        if (showSidebar) {
            NavigationDrawerContent(
                state = state,
                viewModel = viewModel,
                isModalDrawer = false,
                modifier = Modifier.width(sidebarWidth).fillMaxHeight(),
            )
            VerticalDivider(color = ext.line)
        }
        if (showList) {
            NoteListPane(
                state = state,
                viewModel = viewModel,
                showDrawerButton = !showSidebar,
                isTabletWidth = true,
                modifier = Modifier.width(listWidth).fillMaxHeight(),
            )
            VerticalDivider(color = ext.line)
        }
        NoteEditorPane(
            state = state,
            viewModel = viewModel,
            showBackButton = false,
            isTablet = true,
            windowWidthDp = widthDp,
            onAttachFile = onAttachFile,
            onExportPdf = onExportPdf,
            onShareNote = onShareNote,
            modifier = Modifier.weight(1f).fillMaxHeight(),
        )
        if (state.inspectorOpen) {
            VerticalDivider(color = ext.line)
            PropertiesInspectorContent(
                state = state,
                viewModel = viewModel,
                onClose = { viewModel.toggleInspector(widthDp) },
                modifier = Modifier.width(320.dp).fillMaxHeight(),
            )
        }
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
                viewModel.setFindBarOpen(true, replaceExpanded = false)
                return true
            }
            Key.H -> {
                viewModel.setFindBarOpen(true, replaceExpanded = true)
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
