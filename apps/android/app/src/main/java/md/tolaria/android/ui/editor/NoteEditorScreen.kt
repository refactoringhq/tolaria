package md.tolaria.android.ui.editor

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.webkit.WebView
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Image
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.ClickableText
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.FormatListBulleted
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.automirrored.outlined.ViewSidebar
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AttachFile
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.CheckBox
import androidx.compose.material.icons.outlined.CheckBoxOutlineBlank
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Draw
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FormatBold
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.TableChart
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import coil.compose.AsyncImage
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.DeepLinkCodec
import md.tolaria.android.core.markdown.EditorFindEngine
import md.tolaria.android.core.markdown.FormatAction
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.markdown.FrontmatterValue
import md.tolaria.android.core.markdown.InlineAutocompleteEngine
import md.tolaria.android.core.markdown.InlineCompletionKind
import md.tolaria.android.core.markdown.InputTransformEngine
import md.tolaria.android.core.markdown.MarkdownFormatting
import md.tolaria.android.core.markdown.MarkdownSourceBlocks
import md.tolaria.android.core.markdown.MarkdownTables
import md.tolaria.android.core.markdown.SlashCommand
import md.tolaria.android.core.markdown.SourceBlockKind
import md.tolaria.android.core.markdown.TextSelectionRange
import md.tolaria.android.core.markdown.TldrawWhiteboards
import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.model.EditorFontChoice
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.expressivePressScale
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.components.tolariaFilterChipColors
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.TolariaExtendedColors
import java.io.File

@Composable
fun NoteEditorPane(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    showBackButton: Boolean,
    isTablet: Boolean,
    windowWidthDp: Int,
    onAttachFile: () -> Unit,
    onExportPdf: (Note) -> Unit,
    onShareNote: (Note) -> Unit,
    onOpenExternalUrl: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val note = state.selectedNote
    val vaultRoot = remember(state.catalog.activeSummary()?.id) { viewModel.vaultRootForCurrent() }
    val clipboard = LocalClipboardManager.current

    if (note == null) {
        Box(
            modifier = modifier
                .fillMaxSize()
                .background(ext.tile)
                .statusBarsPadding(),
            contentAlignment = Alignment.Center,
        ) {
            EmptyCollectionView(
                icon = Icons.Outlined.Description,
                title = "Select a note",
                subtitle = "Choose a note from your list or create a new one.",
                actionLabel = "New note",
                onAction = { viewModel.createNewNote() },
            )
        }
        return
    }

    val effectiveWidth = note.noteWidth ?: state.snapshot?.vaultConfig?.resolvedDefaultNoteWidth() ?: NoteWidth.NORMAL
    val maxContentWidth = if (effectiveWidth == NoteWidth.WIDE) 1100.dp else 720.dp
    val fontFamily = when (state.settings.editorFont) {
        EditorFontChoice.SYSTEM -> FontFamily.SansSerif
        EditorFontChoice.SERIF -> FontFamily.Serif
    }
    val bodyFontSize = state.settings.editorTextSizeSp.sp
    val docScrollState = rememberScrollState()
    var wysiwygScrollY by remember(note.id) { mutableIntStateOf(0) }
    val useLiveWysiwyg = remember { isWysiwygWebViewSupported() } && note.isMarkdown && state.editor.mode != EditorViewMode.RAW
    val wysiwygController = remember { TolariaWysiwygController() }
    val keyboardController = LocalSoftwareKeyboardController.current
    val isDocScrolled = if (useLiveWysiwyg) wysiwygScrollY >= 44 else docScrollState.value >= 52
    val backlinksCount = remember(state.snapshot?.notes, note.id) {
        val snap = state.snapshot ?: return@remember 0
        md.tolaria.android.core.library.NeighborhoodBuilder.inspectorReferenceGroups(note, snap.notes)
            .sumOf { it.notes.size }
    }

    // Auto-focus WYSIWYG when opening a brand-new note in editing mode
    LaunchedEffect(useLiveWysiwyg, wysiwygController.isReady, note.id) {
        if (useLiveWysiwyg && wysiwygController.isReady && state.editor.isEditing) {
            wysiwygController.focus()
        }
    }

    // Sync Find & Replace highlights directly into TipTap WYSIWYG when open
    LaunchedEffect(
        useLiveWysiwyg,
        wysiwygController.isReady,
        state.editor.findBarOpen,
        state.editor.findQuery,
        state.editor.findOptions,
        state.editor.activeFindIndex,
    ) {
        if (!useLiveWysiwyg || !wysiwygController.isReady) return@LaunchedEffect
        val q = if (state.editor.findBarOpen) state.editor.findQuery else ""
        wysiwygController.setFind(
            query = q,
            caseSensitive = state.editor.findOptions.caseSensitive,
            regex = state.editor.findOptions.regex,
            activeIndex = state.editor.activeFindIndex,
        )
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(ext.tile)
            .statusBarsPadding()
            .imePadding(),
    ) {
        EditorTopBar(
            note = note,
            state = state,
            viewModel = viewModel,
            showBackButton = showBackButton,
            isTablet = isTablet,
            isDocScrolled = isDocScrolled,
            windowWidthDp = windowWidthDp,
            onStartEditing = {
                viewModel.startEditing()
                if (useLiveWysiwyg) wysiwygController.focus()
            },
            onFinishEditing = {
                if (useLiveWysiwyg) wysiwygController.blur()
                keyboardController?.hide()
                viewModel.finishEditing()
            },
            onCopyLink = {
                val active = state.catalog.activeSummary()
                val link = DeepLinkCodec.buildForNote(note, active?.alias, active?.label ?: "vault")
                if (link != null) {
                    clipboard.setText(AnnotatedString(link))
                    viewModel.showSnackbar("Copied Tolaria link")
                }
            },
            onCopyPath = {
                clipboard.setText(AnnotatedString(note.relativePath))
                viewModel.showSnackbar("Copied relative path")
            },
            onExportPdf = { onExportPdf(note) },
            onShareNote = { onShareNote(note) },
        )

        if (state.editor.isFrozenForSync) {
            Surface(color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = "Syncing with GitHub — editing paused momentarily",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
        }

        AnimatedVisibility(
            visible = state.editor.mode == EditorViewMode.READ && note.isMarkdown,
            enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
            exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
        ) {
            Surface(color = ext.well, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(Icons.Outlined.Visibility, contentDescription = null, tint = ext.textSecondary, modifier = Modifier.size(16.dp))
                    Text(
                        text = "Read-only mode",
                        style = MaterialTheme.typography.labelLarge,
                        color = ext.textSecondary,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = {
                            viewModel.setEditorMode(EditorViewMode.RICH)
                            viewModel.startEditing()
                            if (isWysiwygWebViewSupported()) wysiwygController.focus()
                        },
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                    ) {
                        Text("Edit")
                    }
                }
            }
        }

        AnimatedVisibility(
            visible = state.editor.findBarOpen,
            enter = expandVertically(spring(dampingRatio = 0.82f, stiffness = 420f)) + fadeIn(),
            exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 460f)) + fadeOut(),
        ) {
            EditorFindReplaceBar(
                state = state,
                viewModel = viewModel,
                wysiwygController = if (useLiveWysiwyg) wysiwygController else null,
            )
        }

        if (!note.isMarkdown) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                NonMarkdownFileViewer(
                    note = note,
                    draftText = state.editor.draftText,
                    vaultRoot = vaultRoot,
                    onUpdateText = { viewModel.updateEditorDraft(it) },
                    onShare = { onShareNote(note) },
                )
            }
            return@Column
        }

        Box(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentAlignment = Alignment.TopCenter,
        ) {
            val draftText = state.editor.draftText
            val parsedFm = remember(draftText) { FrontmatterParser.parse(draftText) }
            val fmPrefix = remember(draftText, parsedFm.body) {
                val prefixLen = (draftText.length - parsedFm.body.length).coerceAtLeast(0)
                draftText.substring(0, prefixLen)
            }
            val sheetDisplay = (parsedFm.frontmatter["_display"] as? FrontmatterValue.Scalar)
                ?.scalar?.asStringOrNull() == "sheet"

            if (useLiveWysiwyg) {
                Column(modifier = Modifier.fillMaxSize()) {
                    // Compact Note Metadata Pill & Frontmatter notices above live TipTap WYSIWYG canvas
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .widthIn(max = maxContentWidth)
                            .align(Alignment.CenterHorizontally)
                            .padding(horizontal = 20.dp, vertical = 6.dp),
                    ) {
                        EditorMetaPill(
                            note = note,
                            backlinksCount = backlinksCount,
                            onClick = { viewModel.toggleInspector(windowWidthDp) },
                        )
                        when {
                            !parsedFm.hasFrontmatter -> {
                                FrontmatterNoticeCard(
                                    message = "This note has no YAML frontmatter yet.",
                                    actionLabel = "Initialize",
                                    onAction = { viewModel.initializeNoteFrontmatter() },
                                )
                            }
                            parsedFm.malformed -> {
                                FrontmatterNoticeCard(
                                    message = "Frontmatter YAML has a syntax issue and is kept verbatim until repaired.",
                                    actionLabel = "Repair",
                                    onAction = { viewModel.repairNoteFrontmatter() },
                                )
                            }
                        }
                    }

                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        TolariaWysiwygWebEditor(
                            noteId = note.id,
                            markdownBody = parsedFm.body,
                            noteFolderPath = note.folderPath,
                            vaultRoot = vaultRoot,
                            editable = state.editor.mode == EditorViewMode.RICH && !state.editor.isFrozenForSync,
                            fontChoice = state.settings.editorFont,
                            fontSizeSp = state.settings.editorTextSizeSp,
                            wideWidth = effectiveWidth == NoteWidth.WIDE,
                            controller = wysiwygController,
                            onBodyMarkdownChanged = { newBody ->
                                val combined = if (newBody.isEmpty()) fmPrefix else "$fmPrefix$newBody\n"
                                viewModel.updateEditorDraft(combined, combined.length, combined.length)
                            },
                            onFocusChanged = { focused ->
                                if (focused && state.editor.mode == EditorViewMode.RICH && !state.editor.isEditing) {
                                    viewModel.startEditing()
                                }
                            },
                            onWikilinkClicked = { viewModel.followWikilink(it) },
                            onExternalLinkClicked = onOpenExternalUrl,
                            onScrollChanged = { wysiwygScrollY = it },
                            modifier = Modifier.fillMaxSize(),
                        )

                        // Instant native rich preview while Chromium WebView boots (~80ms) to avoid white flash
                        if (!wysiwygController.isReady) {
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(ext.tile)
                                    .verticalScroll(docScrollState)
                                    .padding(horizontal = 20.dp, vertical = 6.dp),
                            ) {
                                RichInteractiveMarkdownDocument(
                                    note = note,
                                    rawContent = draftText,
                                    bodyText = parsedFm.body,
                                    isSheetDisplay = sheetDisplay,
                                    collapsedHeadings = state.editor.collapsedHeadings,
                                    vaultRoot = vaultRoot,
                                    fontFamily = fontFamily,
                                    bodyFontSize = bodyFontSize,
                                    onToggleHeading = { viewModel.toggleHeadingFold(it) },
                                    onToggleTaskLine = { viewModel.toggleTaskAtBodyLine(it) },
                                    onFollowWikilink = { viewModel.followWikilink(it) },
                                    onOpenExternalUrl = onOpenExternalUrl,
                                    onEditSourceBlock = { key -> viewModel.pushOverlay(ActiveOverlay.SourceBlockEditor(key)) },
                                    onEditTable = { key -> viewModel.pushOverlay(ActiveOverlay.TableEditor(key)) },
                                    onEditWhiteboard = { key -> viewModel.pushOverlay(ActiveOverlay.WhiteboardEditor(key)) },
                                    onTapToEdit = { if (state.editor.mode != EditorViewMode.READ) viewModel.startEditing() },
                                )
                            }
                        }
                    }
                }
            } else {
                Column(
                    modifier = Modifier
                        .widthIn(max = maxContentWidth)
                        .fillMaxSize()
                        .verticalScroll(docScrollState)
                        .padding(horizontal = 20.dp, vertical = 10.dp),
                ) {
                    EditorMetaPill(
                        note = note,
                        backlinksCount = backlinksCount,
                        onClick = { viewModel.toggleInspector(windowWidthDp) },
                    )

                    when {
                        !parsedFm.hasFrontmatter -> {
                            FrontmatterNoticeCard(
                                message = "This note has no YAML frontmatter yet.",
                                actionLabel = "Initialize",
                                onAction = { viewModel.initializeNoteFrontmatter() },
                            )
                        }
                        parsedFm.malformed -> {
                            FrontmatterNoticeCard(
                                message = "Frontmatter YAML has a syntax issue and is kept verbatim until repaired.",
                                actionLabel = "Repair",
                                onAction = { viewModel.repairNoteFrontmatter() },
                            )
                        }
                    }

                    Spacer(Modifier.height(8.dp))

                    when {
                        state.editor.mode == EditorViewMode.RAW -> {
                            RawSyntaxHighlightedEditor(
                                text = draftText,
                                selectionStart = state.editor.selectionStart,
                                selectionEnd = state.editor.selectionEnd,
                                enabled = !state.editor.isFrozenForSync,
                                fontSize = bodyFontSize,
                                onValueChange = { text, s, e -> viewModel.updateEditorDraft(text, s, e) },
                                onSelectionChange = { s, e -> viewModel.updateEditorSelection(s, e) },
                            )
                        }
                        state.editor.mode == EditorViewMode.READ || !state.editor.isEditing -> {
                            RichInteractiveMarkdownDocument(
                                note = note,
                                rawContent = draftText,
                                bodyText = parsedFm.body,
                                isSheetDisplay = sheetDisplay,
                                collapsedHeadings = state.editor.collapsedHeadings,
                                vaultRoot = vaultRoot,
                                fontFamily = fontFamily,
                                bodyFontSize = bodyFontSize,
                                onToggleHeading = { viewModel.toggleHeadingFold(it) },
                                onToggleTaskLine = { viewModel.toggleTaskAtBodyLine(it) },
                                onFollowWikilink = { viewModel.followWikilink(it) },
                                onOpenExternalUrl = onOpenExternalUrl,
                                onEditSourceBlock = { key -> viewModel.pushOverlay(ActiveOverlay.SourceBlockEditor(key)) },
                                onEditTable = { key -> viewModel.pushOverlay(ActiveOverlay.TableEditor(key)) },
                                onEditWhiteboard = { key -> viewModel.pushOverlay(ActiveOverlay.WhiteboardEditor(key)) },
                                onTapToEdit = { if (state.editor.mode != EditorViewMode.READ) viewModel.startEditing() },
                            )
                        }
                        else -> {
                            ActiveRichMarkdownComposer(
                                state = state,
                                viewModel = viewModel,
                                fontFamily = fontFamily,
                                bodyFontSize = bodyFontSize,
                            )
                        }
                    }

                    Spacer(Modifier.height(100.dp))
                }
            }

            // Native inline completion popup ([[wikilink]], /slash, @person, :emoji:) above WYSIWYG toolbar
            if (useLiveWysiwyg && wysiwygController.inlineTrigger != null) {
                WysiwygInlineTriggerPopup(
                    trigger = wysiwygController.inlineTrigger!!,
                    notes = state.snapshot?.notes.orEmpty(),
                    onApplyCompletion = { replaceChars, kind, label, insertValue ->
                        wysiwygController.applyInlineCompletion(replaceChars, kind, label, insertValue)
                    },
                    onApplySlash = { replaceChars, action ->
                        wysiwygController.applySlashCommand(replaceChars, action)
                    },
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(start = 16.dp, end = 16.dp, bottom = 74.dp),
                )
            }

            if (state.editor.isEditing || state.editor.mode == EditorViewMode.RAW) {
                FloatingEditorToolbar(
                    state = state,
                    viewModel = viewModel,
                    wysiwygController = if (useLiveWysiwyg) wysiwygController else null,
                    onAttachFile = onAttachFile,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                )
            }
        }
    }
}

@Composable
private fun EditorTopBar(
    note: Note,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    showBackButton: Boolean,
    isTablet: Boolean,
    isDocScrolled: Boolean,
    windowWidthDp: Int,
    onStartEditing: () -> Unit,
    onFinishEditing: () -> Unit,
    onCopyLink: () -> Unit,
    onCopyPath: () -> Unit,
    onExportPdf: () -> Unit,
    onShareNote: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val haptics = LocalHapticFeedback.current
    var moreOpen by remember { mutableStateOf(false) }

    // Scroll-revealed compact title matching prototype `.t-chrome .t-compact`
    val showCompactTitle = !note.isMarkdown || isDocScrolled
    val compactTitleAlpha by animateFloatAsState(
        targetValue = if (showCompactTitle) 1f else 0f,
        animationSpec = spring(dampingRatio = 0.9f, stiffness = 450f),
        label = "compactTitleAlpha",
    )
    val barBg by animateColorAsState(
        targetValue = if (isDocScrolled) ext.paper else ext.tile,
        label = "editorBarBg",
    )

    Column(modifier = Modifier.fillMaxWidth().background(barBg)) {
        Row(
            modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showBackButton) {
                IconButton(onClick = { viewModel.handleAndroidBack() }, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back", tint = MaterialTheme.colorScheme.onSurface)
                }
            } else if (isTablet) {
                IconButton(
                    onClick = {
                        val next = when (state.tabletPaneMode) {
                            TabletPaneMode.ALL_PANES -> TabletPaneMode.LIST_AND_EDITOR
                            TabletPaneMode.LIST_AND_EDITOR -> TabletPaneMode.EDITOR_ONLY
                            TabletPaneMode.EDITOR_ONLY -> TabletPaneMode.ALL_PANES
                        }
                        viewModel.setTabletPaneMode(next)
                    },
                    modifier = Modifier.size(44.dp),
                ) {
                    Icon(Icons.AutoMirrored.Outlined.ViewSidebar, contentDescription = "Toggle pane layout", tint = ext.textSecondary)
                }
            }

            Column(modifier = Modifier.weight(1f).padding(horizontal = 4.dp)) {
                if (state.canRetraceLinkTrail && state.linkTrailPreviousTitle != null) {
                    Text(
                        text = "← ${state.linkTrailPreviousTitle}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.clickable { viewModel.handleAndroidBack() },
                    )
                }
                Text(
                    text = note.title,
                    style = MaterialTheme.typography.titleMedium,
                    color = ext.textHeading,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.alpha(compactTitleAlpha),
                )
            }

            // Single solid Tolaria Blue confirm pill when editing (matching prototype `.t-editnav .t-confirm`)
            if (state.editor.isEditing) {
                val confirmInteraction = remember { MutableInteractionSource() }
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier
                        .padding(end = 4.dp)
                        .size(width = 54.dp, height = 40.dp)
                        .expressivePressScale(confirmInteraction, pressedScale = 0.92f)
                        .clip(RoundedCornerShape(20.dp))
                        .clickable(
                            interactionSource = confirmInteraction,
                            indication = LocalIndication.current,
                            onClick = {
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                onFinishEditing()
                            },
                        ),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = Icons.Outlined.Check,
                            contentDescription = "Finish editing",
                            tint = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.size(21.dp),
                        )
                    }
                }
            } else if (note.isMarkdown && state.editor.mode != EditorViewMode.RAW) {
                IconButton(onClick = onStartEditing, modifier = Modifier.size(44.dp)) {
                    Icon(Icons.Outlined.Edit, contentDescription = "Edit note", tint = MaterialTheme.colorScheme.primary)
                }
            }

            // Whimsical bouncy spring pop + smooth color transition on Favorite Star toggle
            val starScale = remember { Animatable(1f) }
            var prevFavorite by remember(note.id) { mutableStateOf(note.favorite) }
            LaunchedEffect(note.favorite) {
                if (note.favorite != prevFavorite) {
                    prevFavorite = note.favorite
                    if (note.favorite) {
                        starScale.snapTo(0.72f)
                        starScale.animateTo(
                            targetValue = 1f,
                            animationSpec = spring(
                                dampingRatio = Spring.DampingRatioMediumBouncy,
                                stiffness = Spring.StiffnessMedium,
                            ),
                        )
                    }
                }
            }
            val starTint by animateColorAsState(
                targetValue = if (note.favorite) ext.gold else ext.textSecondary,
                label = "favoriteStarTint",
            )
            IconButton(
                onClick = {
                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    viewModel.applyWorkspaceEdit(
                        WorkspaceEdit.ToggleFavorite(note.id),
                        if (note.favorite) "Removed from Favorites" else "Added to Favorites",
                    )
                },
                modifier = Modifier.size(44.dp),
            ) {
                Icon(
                    imageVector = if (note.favorite) Icons.Filled.Star else Icons.Outlined.StarOutline,
                    contentDescription = if (note.favorite) "Remove favorite" else "Add favorite",
                    tint = starTint,
                    modifier = Modifier.scale(starScale.value),
                )
            }

            if (note.isMarkdown) {
                val isRaw = state.editor.mode == EditorViewMode.RAW
                if (isRaw) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.primaryContainer,
                        modifier = Modifier
                            .padding(horizontal = 2.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .clickable { viewModel.setEditorMode(EditorViewMode.RICH) },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = Icons.Outlined.Code,
                                contentDescription = "Switch to Rich view",
                                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                text = "Raw",
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        }
                    }
                } else {
                    IconButton(
                        onClick = { viewModel.setEditorMode(EditorViewMode.RAW) },
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Code,
                            contentDescription = "Switch to Raw Markdown",
                            tint = ext.textSecondary,
                        )
                    }
                }
            }

            IconButton(onClick = { viewModel.toggleInspector(windowWidthDp) }, modifier = Modifier.size(44.dp)) {
                Icon(
                    imageVector = Icons.Outlined.Info,
                    contentDescription = "Properties and links",
                    tint = if (state.inspectorOpen) MaterialTheme.colorScheme.primary else ext.textSecondary,
                )
            }

            Box {
                IconButton(onClick = { moreOpen = true }, modifier = Modifier.size(44.dp)) {
                    Icon(Icons.Outlined.MoreVert, contentDescription = "Note options", tint = ext.textSecondary)
                }
                DropdownMenu(expanded = moreOpen, onDismissRequest = { moreOpen = false }) {
                    if (note.isMarkdown) {
                        DropdownMenuItem(text = { Text("Rich view") }, onClick = { moreOpen = false; viewModel.setEditorMode(EditorViewMode.RICH) })
                        DropdownMenuItem(text = { Text("Read-only mode") }, onClick = { moreOpen = false; viewModel.setEditorMode(EditorViewMode.READ) })
                        DropdownMenuItem(text = { Text("Raw Markdown") }, onClick = { moreOpen = false; viewModel.setEditorMode(EditorViewMode.RAW) })
                        HorizontalDivider()
                        DropdownMenuItem(text = { Text("Find & replace") }, onClick = { moreOpen = false; viewModel.setFindBarOpen(true, true) })
                        DropdownMenuItem(text = { Text("Outline (Table of contents)") }, onClick = { moreOpen = false; viewModel.pushOverlay(ActiveOverlay.Outline) })
                        DropdownMenuItem(text = { Text("Open Neighborhood") }, onClick = { moreOpen = false; viewModel.selectScope(CollectionScope.NeighborhoodScope(note.id)) })
                        HorizontalDivider()
                    }
                    DropdownMenuItem(
                        text = { Text(if (note.organized) "Move to Inbox" else "Mark organized") },
                        onClick = {
                            moreOpen = false
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.SetOrganized(note.id, !note.organized), if (note.organized) "Moved to Inbox" else "Marked organized")
                        },
                    )
                    DropdownMenuItem(
                        text = { Text(if (note.archived) "Restore from Archive" else "Archive note") },
                        onClick = {
                            moreOpen = false
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.SetArchived(note.id, !note.archived), if (note.archived) "Restored" else "Archived")
                        },
                    )
                    DropdownMenuItem(text = { Text("Rename file") }, onClick = { moreOpen = false; viewModel.pushOverlay(ActiveOverlay.RenameNote(note.id)) })
                    if (note.isMarkdown) {
                        DropdownMenuItem(text = { Text("Rename file to title") }, onClick = { moreOpen = false; viewModel.renameSelectedNoteToTitle() })
                        DropdownMenuItem(text = { Text("Duplicate note") }, onClick = { moreOpen = false; viewModel.duplicateSelectedNote() })
                    }
                    DropdownMenuItem(text = { Text("Move to folder") }, onClick = { moreOpen = false; viewModel.pushOverlay(ActiveOverlay.MoveNote(note.id)) })
                    HorizontalDivider()
                    DropdownMenuItem(text = { Text("Copy Tolaria link") }, onClick = { moreOpen = false; onCopyLink() })
                    DropdownMenuItem(text = { Text("Copy relative path") }, onClick = { moreOpen = false; onCopyPath() })
                    DropdownMenuItem(text = { Text("Share") }, onClick = { moreOpen = false; onShareNote() })
                    if (note.isMarkdown) {
                        DropdownMenuItem(text = { Text("Export as PDF") }, onClick = { moreOpen = false; onExportPdf() })
                        DropdownMenuItem(
                            text = { Text(if (note.noteWidth == NoteWidth.WIDE) "Normal width" else "Wide width") },
                            onClick = {
                                moreOpen = false
                                val nextVal = if (note.noteWidth == NoteWidth.WIDE) "normal" else "wide"
                                viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "_width", PropertyValue.Text(nextVal)))
                            },
                        )
                    }
                    HorizontalDivider()
                    DropdownMenuItem(
                        text = { Text("Delete note", color = MaterialTheme.colorScheme.error) },
                        onClick = {
                            moreOpen = false
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteNote(note.id), "Deleted ${note.title}")
                            viewModel.closePhoneEditorToList()
                        },
                    )
                }
            }
        }
        if (isDocScrolled) {
            HorizontalDivider(color = ext.line)
        }
    }
}

@Composable
private fun EditorMetaPill(note: Note, backlinksCount: Int, onClick: () -> Unit) {
    val ext = LocalTolariaColors.current
    val parts = buildList {
        add(note.type)
        if (note.status.isNotBlank()) add(note.status)
        if (note.folderPath.isNotBlank()) add(note.folderPath)
        val stamp = formatRowTimestamp(note.modifiedAt)
        if (stamp.isNotBlank()) add(stamp)
        val linkCount = note.outgoingLinks.size + note.relationships.sumOf { it.values.size } + backlinksCount
        if (linkCount > 0) add(if (linkCount == 1) "1 link" else "$linkCount links")
    }
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = ext.paper,
        modifier = Modifier.clickable(onClick = onClick),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Box(modifier = Modifier.size(8.dp).clip(CircleShape).background(ext.toneInk(note.typeTone)))
            Text(
                text = parts.joinToString(" · "),
                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp),
                color = ext.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Icon(Icons.Outlined.Tune, contentDescription = "Open properties", tint = ext.textFaint, modifier = Modifier.size(14.dp))
        }
    }
}

@Composable
private fun FrontmatterNoticeCard(message: String, actionLabel: String, onAction: () -> Unit) {
    val ext = LocalTolariaColors.current
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = ext.warningBg,
        modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(text = message, style = MaterialTheme.typography.bodyMedium, color = ext.warningText, modifier = Modifier.weight(1f))
            TextButton(onClick = onAction) { Text(actionLabel, color = ext.warningText, fontWeight = FontWeight.SemiBold) }
        }
    }
}

@Composable
private fun EditorFindReplaceBar(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    wysiwygController: TolariaWysiwygController? = null,
) {
    val ext = LocalTolariaColors.current
    val ed = state.editor
    val snap = remember(ed.draftText, ed.findQuery, ed.findOptions, ed.activeFindIndex) {
        EditorFindEngine.search(ed.draftText, ed.findQuery, ed.findOptions, ed.activeFindIndex)
    }
    val matchCount = wysiwygController?.findMatchCount ?: snap.matchCount
    val activeIdx = wysiwygController?.findActiveIndex ?: snap.activeIndex

    Surface(color = ext.well, modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp), tint = ext.textSecondary)
                BasicTextField(
                    value = ed.findQuery,
                    onValueChange = { viewModel.updateFindState(query = it, activeIndex = 0) },
                    singleLine = true,
                    textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(ext.tile)
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                )
                Text(
                    text = if (matchCount == 0) "0" else "${activeIdx + 1}/$matchCount",
                    style = MaterialTheme.typography.labelMedium,
                    color = ext.textSecondary,
                )
                IconButton(
                    onClick = { viewModel.updateFindState(activeIndex = EditorFindEngine.nextIndex(activeIdx, matchCount, -1)) },
                    modifier = Modifier.size(36.dp),
                ) { Icon(Icons.Outlined.KeyboardArrowUp, contentDescription = "Previous match") }
                IconButton(
                    onClick = { viewModel.updateFindState(activeIndex = EditorFindEngine.nextIndex(activeIdx, matchCount, 1)) },
                    modifier = Modifier.size(36.dp),
                ) { Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = "Next match") }
                IconButton(onClick = { viewModel.setFindBarOpen(false) }, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Outlined.Close, contentDescription = "Close find")
                }
            }

            if (ed.findReplaceExpanded) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    BasicTextField(
                        value = ed.replaceQuery,
                        onValueChange = { viewModel.updateFindState(replace = it) },
                        singleLine = true,
                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(ext.tile)
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    )
                    TextButton(
                        onClick = {
                            if (wysiwygController != null) wysiwygController.replaceActiveFind(ed.replaceQuery)
                            else viewModel.replaceActiveFindMatch()
                        },
                    ) { Text("Replace") }
                    TextButton(
                        onClick = {
                            if (wysiwygController != null) wysiwygController.replaceAllFind(ed.replaceQuery)
                            else viewModel.replaceAllFindMatches()
                        },
                    ) { Text("All") }
                }
            }

            val findChipColors = tolariaFilterChipColors()
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = ed.findOptions.caseSensitive,
                    onClick = { viewModel.updateFindState(options = ed.findOptions.copy(caseSensitive = !ed.findOptions.caseSensitive)) },
                    colors = findChipColors,
                    label = { Text("Aa") },
                )
                FilterChip(
                    selected = ed.findOptions.regex,
                    onClick = { viewModel.updateFindState(options = ed.findOptions.copy(regex = !ed.findOptions.regex)) },
                    colors = findChipColors,
                    label = { Text(".*") },
                )
                if (!ed.findReplaceExpanded) {
                    TextButton(onClick = { viewModel.setFindBarOpen(true, replaceExpanded = true) }) { Text("Replace…") }
                }
            }
            if (snap.error != null) {
                Text(snap.error, style = MaterialTheme.typography.labelMedium, color = ext.errorText)
            }
        }
    }
}

@Composable
private fun RichInteractiveMarkdownDocument(
    note: Note,
    rawContent: String,
    bodyText: String,
    isSheetDisplay: Boolean,
    collapsedHeadings: Set<String>,
    vaultRoot: File?,
    fontFamily: FontFamily,
    bodyFontSize: TextUnit,
    onToggleHeading: (String) -> Unit,
    onToggleTaskLine: (Int) -> Unit,
    onFollowWikilink: (String) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
    onEditSourceBlock: (String) -> Unit,
    onEditTable: (String) -> Unit,
    onEditWhiteboard: (String) -> Unit,
    onTapToEdit: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val sourceBlocks = remember(rawContent) { MarkdownSourceBlocks.readBlocks(rawContent) }
    val tables = remember(rawContent) { MarkdownTables.readTables(rawContent) }
    val whiteboards = remember(rawContent) { TldrawWhiteboards.readWhiteboards(rawContent) }

    val lines = remember(bodyText) { bodyText.replace("\r\n", "\n").split("\n") }

    if (isSheetDisplay && tables.isNotEmpty()) {
        Text("Sheet view", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        Spacer(Modifier.height(6.dp))
    }

    var idx = 0
    var activeFoldedH2: String? = null
    while (idx < lines.size) {
        val line = lines[idx]
        val trimmed = line.trim()

        if (trimmed.startsWith("## ")) {
            val hKey = "h2:$idx:${trimmed.removePrefix("## ").trim()}"
            val collapsed = hKey in collapsedHeadings
            activeFoldedH2 = if (collapsed) hKey else null
            CollapsibleH2HeadingRow(
                title = trimmed.removePrefix("## ").trim(),
                collapsed = collapsed,
                fontFamily = fontFamily,
                onClick = { onToggleHeading(hKey) },
            )
            idx++
            continue
        }

        if (activeFoldedH2 != null) {
            if (trimmed.startsWith("# ")) activeFoldedH2 = null else {
                idx++
                continue
            }
        }

        if (trimmed.startsWith("```") || trimmed == "$$") {
            val startIdx = idx
            val fence = if (trimmed == "$$") "$$" else trimmed.takeWhile { it == '`' }
            val info = if (fence == "$$") "math" else trimmed.removePrefix(fence).trim().lowercase()
            val blockLines = mutableListOf<String>()
            idx++
            while (idx < lines.size && lines[idx].trim() != fence) {
                blockLines.add(lines[idx])
                idx++
            }
            if (idx < lines.size) idx++
            val blockBody = blockLines.joinToString("\n")
            val matchedSource = sourceBlocks.firstOrNull { it.content.trim() == blockBody.trim() }
            val matchedBoard = whiteboards.firstOrNull { info.startsWith("tldraw") }

            when {
                info.startsWith("tldraw") || matchedBoard != null -> {
                    val boardKey = matchedBoard?.key ?: "line:$startIdx"
                    WhiteboardBlockCard(
                        caption = "Interactive Whiteboard · ${matchedBoard?.width?.ifBlank { "100%" } ?: "100%"} × ${matchedBoard?.height ?: "520"}",
                        onEdit = { onEditWhiteboard(boardKey) },
                    )
                }
                info == "mermaid" || info == "math" || info == "latex" || info == "tex" -> {
                    val kind = if (info == "mermaid") SourceBlockKind.MERMAID else SourceBlockKind.MATH
                    OfflineDiagramBlockCard(
                        kind = kind,
                        source = blockBody,
                        isDark = ext.dark,
                        onEdit = { onEditSourceBlock(matchedSource?.key ?: "code:$startIdx") },
                    )
                }
                else -> {
                    CodeBlockCard(
                        language = info.ifBlank { "code" },
                        code = blockBody,
                        onEdit = { onEditSourceBlock(matchedSource?.key ?: "code:$startIdx") },
                    )
                }
            }
            continue
        }

        if (trimmed.startsWith("|") && idx + 1 < lines.size && lines[idx + 1].trim().contains("---")) {
            val tblLines = mutableListOf<String>()
            while (idx < lines.size && lines[idx].trim().startsWith("|")) {
                tblLines.add(lines[idx])
                idx++
            }
            val parsed = MarkdownTables.readTables(tblLines.joinToString("\n")).firstOrNull()
            if (parsed != null) {
                val matchingKey = tables.firstOrNull { it.headers == parsed.headers }?.key ?: parsed.key
                MarkdownTableBlock(headers = parsed.headers, rows = parsed.rows, onEdit = { onEditTable(matchingKey) })
            }
            continue
        }

        val imgMatch = Regex("""^!\[([^]]*)]\(([^)]+)\)$""").matchEntire(trimmed)
        val wikiImgMatch = Regex("""^!\[\[([^]]+)]]$""").matchEntire(trimmed)
        if (imgMatch != null || wikiImgMatch != null) {
            val ref = imgMatch?.groupValues?.get(2) ?: wikiImgMatch!!.groupValues[1]
            val alt = imgMatch?.groupValues?.get(1).orEmpty()
            val localFile = remember(vaultRoot, ref, note.folderPath) {
                vaultRoot?.let { AttachmentManager.resolveLocalAttachment(it, ref, note.folderPath) }
            }
            if (localFile != null) {
                AsyncImage(
                    model = localFile,
                    contentDescription = alt.ifBlank { localFile.name },
                    contentScale = ContentScale.FillWidth,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp).clip(RoundedCornerShape(16.dp)),
                )
            } else {
                Surface(shape = RoundedCornerShape(12.dp), color = ext.well, modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                    Text("Image: $ref", style = MaterialTheme.typography.labelMedium, color = ext.textSecondary, modifier = Modifier.padding(12.dp))
                }
            }
            idx++
            continue
        }

        val taskMatch = Regex("""^(\s*)[-*+]\s+\[([ xX])]\s*(.*)$""").matchEntire(line)
        if (taskMatch != null) {
            val lineIndex = idx
            val checked = taskMatch.groupValues[2].equals("x", ignoreCase = true)
            val taskText = taskMatch.groupValues[3]
            InteractiveTaskRow(
                checked = checked,
                taskText = taskText,
                fontFamily = fontFamily,
                bodyFontSize = bodyFontSize,
                onToggle = { onToggleTaskLine(lineIndex) },
                onFollowWikilink = onFollowWikilink,
                onOpenExternalUrl = onOpenExternalUrl,
                onTapPlain = onTapToEdit,
            )
            idx++
            continue
        }

        when {
            trimmed.startsWith("# ") -> {
                Text(
                    text = trimmed.removePrefix("# ").trim(),
                    style = MaterialTheme.typography.headlineMedium.copy(fontFamily = fontFamily),
                    color = ext.textHeading,
                    modifier = Modifier.fillMaxWidth().clickable { onTapToEdit() }.padding(top = 6.dp, bottom = 8.dp),
                )
            }
            trimmed.startsWith("### ") -> {
                Text(
                    text = trimmed.removePrefix("### ").trim(),
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = fontFamily, fontWeight = FontWeight.SemiBold),
                    color = ext.textHeading,
                    modifier = Modifier.padding(top = 12.dp, bottom = 4.dp),
                )
            }
            trimmed.startsWith("> ") -> {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(IntrinsicSize.Min)
                        .padding(vertical = 4.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(ext.well.copy(alpha = 0.6f))
                        .padding(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .width(3.5.dp)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(2.dp))
                            .background(MaterialTheme.colorScheme.primary),
                    )
                    Spacer(Modifier.width(12.dp))
                    InlineRichTextLine(
                        text = trimmed.removePrefix("> "),
                        fontFamily = fontFamily,
                        fontSize = bodyFontSize,
                        italic = true,
                        onFollowWikilink = onFollowWikilink,
                        onOpenExternalUrl = onOpenExternalUrl,
                        onTapPlain = onTapToEdit,
                    )
                }
            }
            trimmed == "---" || trimmed == "***" -> HorizontalDivider(color = ext.line, modifier = Modifier.padding(vertical = 12.dp))
            trimmed.startsWith("- ") || trimmed.startsWith("* ") -> {
                Row(modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("•", style = TextStyle(fontSize = bodyFontSize, color = MaterialTheme.colorScheme.primary))
                    InlineRichTextLine(text = trimmed.drop(2), fontFamily = fontFamily, fontSize = bodyFontSize, onFollowWikilink = onFollowWikilink, onOpenExternalUrl = onOpenExternalUrl, onTapPlain = onTapToEdit)
                }
            }
            trimmed.isEmpty() -> Spacer(Modifier.height(8.dp))
            else -> InlineRichTextLine(text = line, fontFamily = fontFamily, fontSize = bodyFontSize, onFollowWikilink = onFollowWikilink, onOpenExternalUrl = onOpenExternalUrl, onTapPlain = onTapToEdit)
        }
        idx++
    }
}

@Suppress("DEPRECATION")
@Composable
private fun InlineRichTextLine(
    text: String,
    fontFamily: FontFamily,
    fontSize: TextUnit,
    strikethrough: Boolean = false,
    italic: Boolean = false,
    onFollowWikilink: (String) -> Unit,
    onOpenExternalUrl: (String) -> Unit = {},
    onTapPlain: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val primary = MaterialTheme.colorScheme.primary
    val annotated = remember(text, ext, primary, strikethrough, italic) {
        buildAnnotatedString {
            val tokenRegex = Regex("""\[\[([^]]+)]]|\[([^]]+)]\((https?://[^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*|~~([^~]+)~~""")
            var cursor = 0
            for (m in tokenRegex.findAll(text)) {
                if (m.range.first > cursor) append(text.substring(cursor, m.range.first))
                when {
                    m.groups[1] != null -> {
                        val raw = m.groups[1]!!.value
                        val target = raw.substringBefore('|').trim()
                        val display = raw.substringAfter('|', target).trim()
                        pushStringAnnotation("wikilink", target)
                        pushStyle(SpanStyle(color = primary, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline))
                        append(display)
                        pop()
                        pop()
                    }
                    m.groups[2] != null && m.groups[3] != null -> {
                        val label = m.groups[2]!!.value
                        val url = m.groups[3]!!.value
                        pushStringAnnotation("url", url)
                        pushStyle(SpanStyle(color = primary, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline))
                        append(label)
                        pop()
                        pop()
                    }
                    m.groups[4] != null -> {
                        pushStyle(SpanStyle(fontWeight = FontWeight.Bold))
                        append(m.groups[4]!!.value)
                        pop()
                    }
                    m.groups[5] != null -> {
                        pushStyle(SpanStyle(fontFamily = FontFamily.Monospace, color = ext.syntaxCode, background = ext.syntaxCodeBg))
                        append(" ${m.groups[5]!!.value} ")
                        pop()
                    }
                    m.groups[6] != null -> {
                        pushStyle(SpanStyle(fontStyle = FontStyle.Italic))
                        append(m.groups[6]!!.value)
                        pop()
                    }
                    m.groups[7] != null -> {
                        pushStyle(SpanStyle(textDecoration = TextDecoration.LineThrough))
                        append(m.groups[7]!!.value)
                        pop()
                    }
                }
                cursor = m.range.last + 1
            }
            if (cursor < text.length) append(text.substring(cursor))
        }
    }

    ClickableText(
        text = annotated,
        style = TextStyle(
            fontFamily = fontFamily,
            fontSize = fontSize,
            lineHeight = (fontSize.value * 1.55f).sp,
            color = if (strikethrough) ext.textFaint else MaterialTheme.colorScheme.onSurface,
            textDecoration = if (strikethrough) TextDecoration.LineThrough else TextDecoration.None,
            fontStyle = if (italic) FontStyle.Italic else FontStyle.Normal,
        ),
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp),
        onClick = { offset ->
            val link = annotated.getStringAnnotations("wikilink", offset, offset).firstOrNull()
            val url = annotated.getStringAnnotations("url", offset, offset).firstOrNull()
            when {
                link != null -> onFollowWikilink(link.item)
                url != null -> onOpenExternalUrl(url.item)
                else -> onTapPlain()
            }
        },
    )
}

@Composable
private fun ActiveRichMarkdownComposer(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    fontFamily: FontFamily,
    bodyFontSize: TextUnit,
) {
    val ext = LocalTolariaColors.current
    val ed = state.editor
    // Rich mode hides YAML frontmatter and edits only the Markdown body, preserving frontmatter verbatim (E02, E03)
    val parsedSplit = remember(ed.draftText) {
        val parsed = FrontmatterParser.parse(ed.draftText)
        val prefixLen = (ed.draftText.length - parsed.body.length).coerceAtLeast(0)
        ed.draftText.substring(0, prefixLen) to parsed.body
    }
    val fmPrefix = parsedSplit.first
    val bodyOnly = parsedSplit.second

    var fieldValue by remember(ed.noteId, ed.revision) {
        val adjStart = (ed.selectionStart - fmPrefix.length).coerceIn(0, bodyOnly.length)
        val adjEnd = (ed.selectionEnd - fmPrefix.length).coerceIn(0, bodyOnly.length)
        mutableStateOf(
            TextFieldValue(
                text = bodyOnly,
                selection = TextRange(adjStart, adjEnd),
            ),
        )
    }

    val completion = remember(fieldValue.text, fieldValue.selection, state.snapshot?.notes) {
        InlineAutocompleteEngine.detect(fieldValue.text, fieldValue.selection.start, state.snapshot?.notes.orEmpty())
    }

    val slashQuery = remember(fieldValue.text, fieldValue.selection) {
        val pos = fieldValue.selection.start.coerceIn(0, fieldValue.text.length)
        val lineStart = fieldValue.text.lastIndexOf('\n', pos - 1) + 1
        val linePrefix = fieldValue.text.substring(lineStart, pos)
        if (linePrefix.startsWith("/") && !linePrefix.contains(' ')) linePrefix.drop(1) else null
    }

    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (completion != null && completion.suggestions.isNotEmpty()) {
            Surface(shape = RoundedCornerShape(16.dp), color = ext.well, tonalElevation = 4.dp) {
                Column(modifier = Modifier.fillMaxWidth().padding(6.dp)) {
                    Text(
                        text = when (completion.kind) {
                            InlineCompletionKind.WIKILINK -> "Link to note"
                            InlineCompletionKind.PERSON_MENTION -> "Mention person"
                            InlineCompletionKind.EMOJI -> "Emoji"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                    completion.suggestions.take(6).forEach { suggestion ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    val res = InlineAutocompleteEngine.applySuggestion(fieldValue.text, completion, suggestion)
                                    fieldValue = TextFieldValue(res.text, TextRange(res.selection.start, res.selection.end))
                                    viewModel.updateEditorDraft(fmPrefix + res.text, fmPrefix.length + res.selection.start, fmPrefix.length + res.selection.end)
                                }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(suggestion.label, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading)
                            suggestion.subtitle?.takeIf { it.isNotBlank() }?.let { sub ->
                                Text(sub, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                            }
                        }
                    }
                }
            }
        }

        if (slashQuery != null) {
            val needle = slashQuery.lowercase()
            val cmds = remember(needle) {
                SlashCommand.entries.filter {
                    needle.isEmpty() || it.label.lowercase().contains(needle) || it.aliases.contains(needle)
                }.take(7)
            }
            if (cmds.isNotEmpty()) {
                Surface(shape = RoundedCornerShape(16.dp), color = ext.well, tonalElevation = 4.dp) {
                    Column(modifier = Modifier.fillMaxWidth().padding(6.dp)) {
                        Text(
                            text = "Slash commands",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                        cmds.forEach { cmd ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable {
                                        val pos = fieldValue.selection.start
                                        val lineStart = fieldValue.text.lastIndexOf('\n', pos - 1) + 1
                                        val stripped = fieldValue.text.removeRange(lineStart, pos)
                                        val action = cmd.formatAction
                                        if (action != null) {
                                            val res = MarkdownFormatting.apply(stripped, TextSelectionRange(lineStart, lineStart), action)
                                            fieldValue = TextFieldValue(res.text, TextRange(res.selection.start, res.selection.end))
                                            viewModel.updateEditorDraft(fmPrefix + res.text, fmPrefix.length + res.selection.start, fmPrefix.length + res.selection.end)
                                        } else {
                                            fieldValue = TextFieldValue(stripped, TextRange(lineStart))
                                            viewModel.updateEditorDraft(fmPrefix + stripped, fmPrefix.length + lineStart, fmPrefix.length + lineStart)
                                        }
                                    }
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(cmd.label, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading)
                                Text("/${cmd.name.lowercase()}", style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                            }
                        }
                    }
                }
            }
        }

        val primaryColor = MaterialTheme.colorScheme.primary
        val liveRichTransform = remember(ext, primaryColor, bodyFontSize) {
            VisualTransformation { annotated ->
                TransformedText(styleRichMarkdownLive(annotated.text, ext, primaryColor, bodyFontSize), OffsetMapping.Identity)
            }
        }

        BasicTextField(
            value = fieldValue,
            onValueChange = { incoming ->
                val transformed = InputTransformEngine.applyTypingTransforms(incoming.text, incoming.selection.start)
                val finalValue = if (transformed != null) {
                    TextFieldValue(transformed.text, TextRange(transformed.selection.start, transformed.selection.end))
                } else incoming
                fieldValue = finalValue
                if (finalValue.text != bodyOnly) {
                    viewModel.updateEditorDraft(fmPrefix + finalValue.text, fmPrefix.length + finalValue.selection.start, fmPrefix.length + finalValue.selection.end)
                } else {
                    viewModel.updateEditorSelection(fmPrefix.length + finalValue.selection.start, fmPrefix.length + finalValue.selection.end)
                }
            },
            enabled = !ed.isFrozenForSync,
            visualTransformation = liveRichTransform,
            textStyle = TextStyle(
                fontFamily = fontFamily,
                fontSize = bodyFontSize,
                lineHeight = (bodyFontSize.value * 1.55f).sp,
                color = MaterialTheme.colorScheme.onSurface,
            ),
            cursorBrush = SolidColor(primaryColor),
            modifier = Modifier.fillMaxWidth().heightIn(min = 420.dp),
        )
    }
}

/**
 * Live WYSIWYG-styled VisualTransformation for active Rich editing using 1:1 OffsetMapping.Identity
 * so cursor, Gboard IME composition, selection, and slash/wikilink menus stay exact while headings,
 * bold, italic, strikethrough, inline code, quotes, tasks, and wikilinks render styled live.
 */
private fun styleRichMarkdownLive(
    src: String,
    ext: TolariaExtendedColors,
    primary: Color,
    bodySize: TextUnit,
): AnnotatedString = buildAnnotatedString {
    append(src)
    val lines = src.split("\n")
    var offset = 0
    for (line in lines) {
        val end = offset + line.length
        val trimmed = line.trimStart()
        val leadingWs = line.length - trimmed.length
        when {
            trimmed.startsWith("# ") -> {
                addStyle(SpanStyle(color = ext.textFaint, fontSize = 14.sp), offset + leadingWs, (offset + leadingWs + 2).coerceAtMost(end))
                addStyle(SpanStyle(color = ext.textHeading, fontSize = (bodySize.value + 9f).sp, fontWeight = FontWeight.Bold), (offset + leadingWs + 2).coerceAtMost(end), end)
            }
            trimmed.startsWith("## ") -> {
                addStyle(SpanStyle(color = ext.textFaint, fontSize = 14.sp), offset + leadingWs, (offset + leadingWs + 3).coerceAtMost(end))
                addStyle(SpanStyle(color = ext.textHeading, fontSize = (bodySize.value + 4f).sp, fontWeight = FontWeight.SemiBold), (offset + leadingWs + 3).coerceAtMost(end), end)
            }
            trimmed.startsWith("### ") -> {
                addStyle(SpanStyle(color = ext.textFaint, fontSize = 13.sp), offset + leadingWs, (offset + leadingWs + 4).coerceAtMost(end))
                addStyle(SpanStyle(color = ext.textHeading, fontSize = (bodySize.value + 1.5f).sp, fontWeight = FontWeight.SemiBold), (offset + leadingWs + 4).coerceAtMost(end), end)
            }
            trimmed.startsWith("> ") -> {
                addStyle(SpanStyle(color = primary, fontWeight = FontWeight.Bold), offset + leadingWs, (offset + leadingWs + 2).coerceAtMost(end))
                addStyle(SpanStyle(color = ext.textSecondary, fontStyle = FontStyle.Italic), (offset + leadingWs + 2).coerceAtMost(end), end)
            }
            trimmed.startsWith("- [x] ") || trimmed.startsWith("- [X] ") -> {
                addStyle(SpanStyle(color = primary, fontWeight = FontWeight.Bold), offset + leadingWs, (offset + leadingWs + 6).coerceAtMost(end))
                addStyle(SpanStyle(color = ext.textFaint, textDecoration = TextDecoration.LineThrough), (offset + leadingWs + 6).coerceAtMost(end), end)
            }
            trimmed.startsWith("- [ ] ") -> {
                addStyle(SpanStyle(color = primary, fontWeight = FontWeight.SemiBold), offset + leadingWs, (offset + leadingWs + 6).coerceAtMost(end))
            }
        }
        offset = end + 1
    }
    Regex("""\[\[([^]]+)]]""").findAll(src).forEach { m ->
        val s = m.range.first
        val e = m.range.last + 1
        addStyle(SpanStyle(color = ext.textFaint, fontSize = 12.sp), s, (s + 2).coerceAtMost(e))
        addStyle(SpanStyle(color = primary, fontWeight = FontWeight.Medium, textDecoration = TextDecoration.Underline), (s + 2).coerceAtMost(e), (e - 2).coerceAtLeast(s))
        addStyle(SpanStyle(color = ext.textFaint, fontSize = 12.sp), (e - 2).coerceAtLeast(s), e)
    }
    Regex("""\*\*([^*]+)\*\*""").findAll(src).forEach { m ->
        val s = m.range.first
        val e = m.range.last + 1
        addStyle(SpanStyle(color = ext.textFaint), s, (s + 2).coerceAtMost(e))
        addStyle(SpanStyle(fontWeight = FontWeight.Bold, color = ext.textHeading), (s + 2).coerceAtMost(e), (e - 2).coerceAtLeast(s))
        addStyle(SpanStyle(color = ext.textFaint), (e - 2).coerceAtLeast(s), e)
    }
    Regex("""(?<!\*)\*([^*]+)\*(?!\*)""").findAll(src).forEach { m ->
        val s = m.range.first
        val e = m.range.last + 1
        addStyle(SpanStyle(color = ext.textFaint), s, (s + 1).coerceAtMost(e))
        addStyle(SpanStyle(fontStyle = FontStyle.Italic), (s + 1).coerceAtMost(e), (e - 1).coerceAtLeast(s))
        addStyle(SpanStyle(color = ext.textFaint), (e - 1).coerceAtLeast(s), e)
    }
    Regex("""~~([^~]+)~~""").findAll(src).forEach { m ->
        val s = m.range.first
        val e = m.range.last + 1
        addStyle(SpanStyle(color = ext.textFaint), s, (s + 2).coerceAtMost(e))
        addStyle(SpanStyle(textDecoration = TextDecoration.LineThrough, color = ext.textSecondary), (s + 2).coerceAtMost(e), (e - 2).coerceAtLeast(s))
        addStyle(SpanStyle(color = ext.textFaint), (e - 2).coerceAtLeast(s), e)
    }
    Regex("""`([^`]+)`""").findAll(src).forEach { m ->
        addStyle(
            SpanStyle(fontFamily = FontFamily.Monospace, color = ext.syntaxCode, background = ext.syntaxCodeBg),
            m.range.first,
            m.range.last + 1,
        )
    }
}

@Composable
private fun RawSyntaxHighlightedEditor(
    text: String,
    selectionStart: Int,
    selectionEnd: Int,
    enabled: Boolean,
    fontSize: TextUnit,
    onValueChange: (String, Int, Int) -> Unit,
    onSelectionChange: (Int, Int) -> Unit,
) {
    val ext = LocalTolariaColors.current
    var value by remember(text) {
        mutableStateOf(
            TextFieldValue(
                text = text,
                selection = TextRange(selectionStart.coerceIn(0, text.length), selectionEnd.coerceIn(0, text.length)),
            ),
        )
    }

    val highlightTransform = remember(ext) {
        VisualTransformation { annotated ->
            TransformedText(highlightMarkdownAndYaml(annotated.text, ext), OffsetMapping.Identity)
        }
    }

    BasicTextField(
        value = value,
        onValueChange = { next ->
            value = next
            if (next.text != text) onValueChange(next.text, next.selection.start, next.selection.end)
            else onSelectionChange(next.selection.start, next.selection.end)
        },
        enabled = enabled,
        visualTransformation = highlightTransform,
        textStyle = TextStyle(
            fontFamily = FontFamily.Monospace,
            fontSize = (fontSize.value - 2f).coerceAtLeast(13f).sp,
            lineHeight = (fontSize.value * 1.45f).sp,
            color = MaterialTheme.colorScheme.onSurface,
        ),
        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
        modifier = Modifier.fillMaxWidth().heightIn(min = 480.dp),
    )
}

private fun highlightMarkdownAndYaml(src: String, ext: TolariaExtendedColors): AnnotatedString = buildAnnotatedString {
    append(src)
    val lines = src.split("\n")
    var offset = 0
    var inFrontmatter = false
    lines.forEachIndexed { i, line ->
        val end = offset + line.length
        when {
            i == 0 && line.trim() == "---" -> {
                inFrontmatter = true
                addStyle(SpanStyle(color = ext.syntaxKey, fontWeight = FontWeight.Bold), offset, end)
            }
            inFrontmatter && line.trim() == "---" -> {
                inFrontmatter = false
                addStyle(SpanStyle(color = ext.syntaxKey, fontWeight = FontWeight.Bold), offset, end)
            }
            inFrontmatter -> {
                val colon = line.indexOf(':')
                if (colon > 0) {
                    addStyle(SpanStyle(color = ext.syntaxKey, fontWeight = FontWeight.Medium), offset, offset + colon + 1)
                    if (colon + 1 < line.length) addStyle(SpanStyle(color = ext.syntaxValue), offset + colon + 1, end)
                }
            }
            line.trimStart().startsWith("#") -> addStyle(SpanStyle(color = ext.syntaxHeading, fontWeight = FontWeight.Bold), offset, end)
            line.trimStart().startsWith(">") -> addStyle(SpanStyle(color = ext.syntaxMuted, fontStyle = FontStyle.Italic), offset, end)
            line.trimStart().startsWith("```") -> addStyle(SpanStyle(color = ext.syntaxCode), offset, end)
        }
        offset = end + 1
    }
    Regex("""\[\[[^]]+]]""").findAll(src).forEach { m ->
        addStyle(SpanStyle(color = ext.syntaxLink, fontWeight = FontWeight.Medium), m.range.first, m.range.last + 1)
    }
    Regex("""\*\*[^*]+\*\*""").findAll(src).forEach { m ->
        addStyle(SpanStyle(fontWeight = FontWeight.Bold), m.range.first, m.range.last + 1)
    }
    Regex("""`[^`]+`""").findAll(src).forEach { m ->
        addStyle(SpanStyle(color = ext.syntaxCode, background = ext.syntaxCodeBg), m.range.first, m.range.last + 1)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FloatingEditorToolbar(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    wysiwygController: TolariaWysiwygController? = null,
    onAttachFile: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val activeTray = state.editor.activeToolbarTray
    val clipboard = LocalClipboardManager.current
    val activeMarks = wysiwygController?.activeState

    fun dispatchFormat(action: FormatAction, plainText: String = "") {
        if (wysiwygController != null) {
            val payload = if (plainText.isNotEmpty()) mapOf("text" to plainText) else emptyMap()
            wysiwygController.execCommand(action, payload)
        } else {
            viewModel.applyFormatAction(action, plainText = plainText)
        }
    }

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AnimatedVisibility(
            visible = activeTray != null,
            enter = fadeIn(spring(stiffness = 500f)) + expandVertically(spring(dampingRatio = 0.72f, stiffness = 420f)),
            exit = fadeOut(spring(stiffness = 550f)) + shrinkVertically(spring(dampingRatio = 0.85f, stiffness = 480f)),
        ) {
            val shownTray = activeTray ?: "format"
            Surface(shape = RoundedCornerShape(22.dp), color = ext.well, tonalElevation = 6.dp, shadowElevation = 4.dp) {
                FlowRow(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val trayActions: List<Pair<String, FormatAction>> = when (shownTray) {
                        "format" -> listOf(
                            "Bold" to FormatAction.BOLD,
                            "Italic" to FormatAction.ITALIC,
                            "Strike" to FormatAction.STRIKE,
                            "Code" to FormatAction.CODE,
                            "Highlight" to FormatAction.HIGHLIGHT,
                            "H1" to FormatAction.HEADING1,
                            "H2" to FormatAction.HEADING2,
                            "H3" to FormatAction.HEADING3,
                            "H4" to FormatAction.HEADING4,
                            "H5" to FormatAction.HEADING5,
                            "H6" to FormatAction.HEADING6,
                        )
                        "lists" -> listOf(
                            "Bullet" to FormatAction.BULLET_LIST,
                            "Numbered" to FormatAction.ORDERED_LIST,
                            "Checklist" to FormatAction.TASK_LIST,
                            "Quote" to FormatAction.QUOTE,
                            "Indent" to FormatAction.INDENT,
                            "Outdent" to FormatAction.OUTDENT,
                        )
                        "insert" -> listOf(
                            "Wikilink" to FormatAction.WIKILINK,
                            "Link" to FormatAction.LINK,
                            "Code block" to FormatAction.CODE_BLOCK,
                            "Mermaid" to FormatAction.MERMAID,
                            "Math" to FormatAction.MATH_BLOCK,
                            "Table" to FormatAction.TABLE,
                            "Whiteboard" to FormatAction.WHITEBOARD,
                            "Divider" to FormatAction.DIVIDER,
                        )
                        else -> listOf(
                            "Paste plain" to FormatAction.PASTE_PLAIN_TEXT,
                            "+ Row" to FormatAction.TABLE_ADD_ROW_AFTER,
                            "+ Column" to FormatAction.TABLE_ADD_COLUMN_AFTER,
                            "- Row" to FormatAction.TABLE_DELETE_ROW,
                            "- Column" to FormatAction.TABLE_DELETE_COLUMN,
                        )
                    }

                    trayActions.forEach { (label, action) ->
                        val isMarkActive = activeMarks?.isFormatActive(action) == true
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (isMarkActive) MaterialTheme.colorScheme.primaryContainer else ext.tile,
                            modifier = Modifier.clickable {
                                val paste = if (action == FormatAction.PASTE_PLAIN_TEXT) clipboard.getText()?.text.orEmpty() else ""
                                dispatchFormat(action, plainText = paste)
                            },
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelLarge.copy(
                                    fontWeight = if (isMarkActive) FontWeight.SemiBold else FontWeight.Medium,
                                ),
                                color = if (isMarkActive) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                    }

                    if (shownTray == "insert") {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.clickable { onAttachFile() },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(Icons.Outlined.AttachFile, contentDescription = null, modifier = Modifier.size(16.dp))
                                Text("Attach file", style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
        }

        Surface(shape = RoundedCornerShape(28.dp), color = ext.well, tonalElevation = 6.dp, shadowElevation = 6.dp) {
            Row(
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                FloatingToolbarButton(
                    icon = Icons.Outlined.FormatBold,
                    contentDescription = "Format text",
                    active = activeTray == "format" || activeMarks?.bold == true || activeMarks?.italic == true,
                    onClick = { viewModel.setToolbarTray("format") },
                )
                FloatingToolbarButton(
                    icon = Icons.AutoMirrored.Outlined.FormatListBulleted,
                    contentDescription = "Lists and blocks",
                    active = activeTray == "lists" || activeMarks?.bulletList == true || activeMarks?.taskList == true,
                    onClick = { viewModel.setToolbarTray("lists") },
                )
                FloatingToolbarButton(
                    icon = Icons.Outlined.Link,
                    contentDescription = "Insert wikilink",
                    active = activeMarks?.link == true,
                    onClick = { dispatchFormat(FormatAction.WIKILINK) },
                )
                FloatingToolbarButton(
                    icon = Icons.Outlined.Add,
                    contentDescription = "Insert blocks",
                    active = activeTray == "insert",
                    onClick = { viewModel.setToolbarTray("insert") },
                )
                FloatingToolbarButton(
                    icon = Icons.Outlined.MoreHoriz,
                    contentDescription = "More edit actions",
                    active = activeTray == "more",
                    onClick = { viewModel.setToolbarTray("more") },
                )
                val undoEnabled = (wysiwygController?.activeState?.canUndo == true) || state.canUndo
                val redoEnabled = (wysiwygController?.activeState?.canRedo == true) || state.canRedo
                IconButton(
                    onClick = {
                        if (wysiwygController?.activeState?.canUndo == true) wysiwygController.undo()
                        else viewModel.undoLastWorkspaceEdit()
                    },
                    enabled = undoEnabled,
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(Icons.AutoMirrored.Outlined.Undo, contentDescription = "Undo")
                }
                IconButton(
                    onClick = {
                        if (wysiwygController?.activeState?.canRedo == true) wysiwygController.redo()
                        else viewModel.redoLastWorkspaceEdit()
                    },
                    enabled = redoEnabled,
                    modifier = Modifier.size(40.dp),
                ) {
                    Icon(Icons.AutoMirrored.Outlined.Redo, contentDescription = "Redo")
                }
            }
        }
    }
}

@Composable
private fun WysiwygInlineTriggerPopup(
    trigger: WysiwygInlineTrigger,
    notes: List<Note>,
    onApplyCompletion: (replaceChars: Int, kind: String, label: String, insertValue: String) -> Unit,
    onApplySlash: (replaceChars: Int, action: FormatAction) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val needle = trigger.query.lowercase()
    when (trigger.kind) {
        "slash" -> {
            val cmds = remember(needle) {
                SlashCommand.entries.filter {
                    it.formatAction != null && (needle.isEmpty() || it.label.lowercase().contains(needle) || it.aliases.contains(needle))
                }.take(6)
            }
            if (cmds.isEmpty()) return
            Surface(
                modifier = modifier.fillMaxWidth().widthIn(max = 460.dp),
                shape = RoundedCornerShape(18.dp),
                color = ext.panel,
                tonalElevation = 8.dp,
                shadowElevation = 8.dp,
            ) {
                Column(modifier = Modifier.padding(8.dp)) {
                    Text(
                        text = "Slash commands",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                    cmds.forEach { cmd ->
                        val action = cmd.formatAction ?: return@forEach
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { onApplySlash(trigger.replaceChars, action) }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(cmd.label, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading)
                            Text("/${cmd.name.lowercase()}", style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                        }
                    }
                }
            }
        }

        "wikilink", "mention", "emoji" -> {
            val synthetic = when (trigger.kind) {
                "wikilink" -> "[[${trigger.query}"
                "mention" -> "@${trigger.query}"
                else -> ":${trigger.query}"
            }
            val completion = remember(synthetic, notes) {
                InlineAutocompleteEngine.detect(synthetic, synthetic.length, notes)
            } ?: return
            if (completion.suggestions.isEmpty()) return
            Surface(
                modifier = modifier.fillMaxWidth().widthIn(max = 460.dp),
                shape = RoundedCornerShape(18.dp),
                color = ext.panel,
                tonalElevation = 8.dp,
                shadowElevation = 8.dp,
            ) {
                Column(modifier = Modifier.padding(8.dp)) {
                    Text(
                        text = when (trigger.kind) {
                            "wikilink" -> "Link to note"
                            "mention" -> "Mention person"
                            else -> "Emoji"
                        },
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                    completion.suggestions.take(6).forEach { suggestion ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    onApplyCompletion(trigger.replaceChars, trigger.kind, suggestion.label, suggestion.insertValue)
                                }
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(suggestion.label, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                            suggestion.subtitle?.takeIf { it.isNotBlank() }?.let { sub ->
                                Spacer(Modifier.width(8.dp))
                                Text(sub, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FloatingToolbarButton(
    icon: ImageVector,
    contentDescription: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val interaction = remember { MutableInteractionSource() }
    val bg by animateColorAsState(
        targetValue = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent,
        label = "toolbarBtnBg",
    )
    val tint by animateColorAsState(
        targetValue = if (active) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
        label = "toolbarBtnTint",
    )
    val iconScale by animateFloatAsState(
        targetValue = if (active) 1.08f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
        label = "toolbarBtnScale",
    )
    Box(
        modifier = Modifier
            .size(42.dp)
            .expressivePressScale(interaction, pressedScale = 0.9f)
            .clip(RoundedCornerShape(16.dp))
            .background(bg)
            .clickable(
                interactionSource = interaction,
                indication = LocalIndication.current,
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint,
            modifier = Modifier.size(21.dp).scale(iconScale),
        )
    }
}

@Composable
private fun CollapsibleH2HeadingRow(
    title: String,
    collapsed: Boolean,
    fontFamily: FontFamily,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val rotation by animateFloatAsState(
        targetValue = if (collapsed) -90f else 0f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 450f),
        label = "h2ChevronRotation",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .semantics { heading() }
            .clickable(onClick = onClick)
            .padding(top = 18.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            imageVector = Icons.Outlined.ExpandMore,
            contentDescription = if (collapsed) "Expand section" else "Collapse section",
            tint = ext.textFaint,
            modifier = Modifier.size(18.dp).rotate(rotation),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge.copy(fontFamily = fontFamily, fontWeight = FontWeight.SemiBold),
            color = ext.textHeading,
        )
    }
}

@Composable
private fun InteractiveTaskRow(
    checked: Boolean,
    taskText: String,
    fontFamily: FontFamily,
    bodyFontSize: TextUnit,
    onToggle: () -> Unit,
    onFollowWikilink: (String) -> Unit,
    onOpenExternalUrl: (String) -> Unit,
    onTapPlain: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val haptics = LocalHapticFeedback.current
    val checkScale = remember { Animatable(1f) }
    var prevChecked by remember { mutableStateOf(checked) }
    LaunchedEffect(checked) {
        if (checked != prevChecked) {
            prevChecked = checked
            if (checked) {
                checkScale.snapTo(0.75f)
                checkScale.animateTo(
                    targetValue = 1f,
                    animationSpec = spring(
                        dampingRatio = Spring.DampingRatioMediumBouncy,
                        stiffness = Spring.StiffnessMedium,
                    ),
                )
            }
        }
    }
    val boxTint by animateColorAsState(
        targetValue = if (checked) MaterialTheme.colorScheme.primary else ext.textSecondary,
        label = "taskCheckboxTint",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .clickable {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onToggle()
            }
            .padding(vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = if (checked) Icons.Outlined.CheckBox else Icons.Outlined.CheckBoxOutlineBlank,
            contentDescription = if (checked) "Completed task" else "Incomplete task",
            tint = boxTint,
            modifier = Modifier.size(22.dp).scale(checkScale.value),
        )
        InlineRichTextLine(
            text = taskText,
            fontFamily = fontFamily,
            fontSize = bodyFontSize,
            strikethrough = checked,
            onFollowWikilink = onFollowWikilink,
            onOpenExternalUrl = onOpenExternalUrl,
            onTapPlain = onTapPlain,
        )
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun OfflineDiagramBlockCard(
    kind: SourceBlockKind,
    source: String,
    isDark: Boolean,
    onEdit: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val label = if (kind == SourceBlockKind.MERMAID) "Mermaid diagram" else "Math expression"
    var renderWebView by remember { mutableStateOf(false) }

    Surface(shape = RoundedCornerShape(16.dp), color = ext.well, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, modifier = Modifier.weight(1f))
                TextButton(onClick = { renderWebView = !renderWebView }) { Text(if (renderWebView) "Source" else "Render") }
                TextButton(onClick = onEdit) { Text("Edit") }
            }
            if (renderWebView) {
                val escapedSource = remember(source) { source.replace("\\", "\\\\").replace("`", "\\`").replace("$", "\\$") }
                val kindArg = if (kind == SourceBlockKind.MERMAID) "mermaid" else "math"
                AndroidView(
                    factory = { ctx ->
                        WebView(ctx).apply {
                            settings.javaScriptEnabled = true
                            settings.allowFileAccess = true
                            loadUrl("file:///android_asset/diagram-renderer.html")
                        }
                    },
                    update = { webView ->
                        webView.evaluateJavascript("window.renderTolariaDiagram && window.renderTolariaDiagram('$kindArg', `$escapedSource`, $isDark);", null)
                    },
                    modifier = Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(10.dp)),
                )
            } else {
                Text(
                    text = source,
                    style = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 13.sp, color = ext.textHeading),
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(ext.tile).padding(10.dp),
                )
            }
        }
    }
}

@Composable
private fun CodeBlockCard(language: String, code: String, onEdit: () -> Unit) {
    val ext = LocalTolariaColors.current
    Surface(shape = RoundedCornerShape(14.dp), color = ext.well, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Column(modifier = Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(language.uppercase(), style = MaterialTheme.typography.labelMedium, color = ext.textSecondary, modifier = Modifier.weight(1f))
                TextButton(onClick = onEdit, contentPadding = PaddingValues(horizontal = 8.dp)) { Text("Edit") }
            }
            Text(
                text = code,
                style = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 13.sp, color = ext.syntaxCode),
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            )
        }
    }
}

@Composable
private fun MarkdownTableBlock(headers: List<String>, rows: List<List<String>>, onEdit: () -> Unit) {
    val ext = LocalTolariaColors.current
    Surface(shape = RoundedCornerShape(14.dp), color = ext.well, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp)) {
        Column(modifier = Modifier.padding(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.TableChart, contentDescription = null, modifier = Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(6.dp))
                Text("Table (${rows.size} rows)", style = MaterialTheme.typography.labelLarge, color = ext.textSecondary, modifier = Modifier.weight(1f))
                TextButton(onClick = onEdit) { Text("Edit table") }
            }
            Column(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).clip(RoundedCornerShape(10.dp)).background(ext.tile),
            ) {
                Row(modifier = Modifier.background(ext.well)) {
                    headers.forEach { h ->
                        Text(text = h, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold), modifier = Modifier.width(120.dp).padding(8.dp))
                    }
                }
                rows.forEach { row ->
                    HorizontalDivider(color = ext.line)
                    Row {
                        headers.indices.forEach { c ->
                            Text(text = row.getOrElse(c) { "" }, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.width(120.dp).padding(8.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WhiteboardBlockCard(caption: String, onEdit: () -> Unit) {
    val ext = LocalTolariaColors.current
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = ext.well,
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp).clickable(onClick = onEdit),
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(Icons.Outlined.Draw, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(28.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("Whiteboard", style = MaterialTheme.typography.titleMedium, color = ext.textHeading)
                Text(caption, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
            }
            OutlinedButton(onClick = onEdit) { Text("Open") }
        }
    }
}

@Composable
private fun NonMarkdownFileViewer(
    note: Note,
    draftText: String,
    vaultRoot: File?,
    onUpdateText: (String) -> Unit,
    onShare: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val file = remember(vaultRoot, note.relativePath) { vaultRoot?.let { File(it, note.relativePath) } }
    val extension = note.relativePath.substringAfterLast('.', "").lowercase()

    when {
        note.fileKind == FileKind.TEXT -> {
            Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
                Text(note.relativePath, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary)
                Spacer(Modifier.height(8.dp))
                if (extension == "csv") {
                    val csvRows = remember(draftText) { draftText.lines().filter { it.isNotBlank() }.map { it.split(",") } }
                    if (csvRows.isNotEmpty()) {
                        MarkdownTableBlock(headers = csvRows.first(), rows = csvRows.drop(1).take(100), onEdit = {})
                    }
                }
                BasicTextField(
                    value = draftText,
                    onValueChange = onUpdateText,
                    textStyle = TextStyle(fontFamily = FontFamily.Monospace, fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface),
                    cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                    modifier = Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),
                )
            }
        }
        extension in setOf("png", "jpg", "jpeg", "webp", "gif") && file != null && file.exists() -> {
            Box(modifier = Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                AsyncImage(
                    model = file,
                    contentDescription = note.title,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(16.dp)),
                )
            }
        }
        extension == "pdf" && file != null && file.exists() -> NativePdfViewer(file = file, onShare = onShare)
        else -> EmptyCollectionView(
            icon = Icons.Outlined.Description,
            title = note.filename,
            subtitle = "Preview not supported for .$extension files. Share to open in another app.",
            actionLabel = "Share file",
            onAction = onShare,
        )
    }
}

@Composable
private fun NativePdfViewer(file: File, onShare: () -> Unit) {
    val pages = remember(file) {
        runCatching {
            val list = mutableListOf<Bitmap>()
            ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                PdfRenderer(pfd).use { renderer ->
                    val count = renderer.pageCount.coerceAtMost(20)
                    for (i in 0 until count) {
                        renderer.openPage(i).use { page ->
                            val bmp = Bitmap.createBitmap(page.width.coerceAtLeast(1), page.height.coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                            page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            list.add(bmp)
                        }
                    }
                }
            }
            list
        }.getOrElse { emptyList() }
    }

    DisposableEffect(pages) {
        onDispose { pages.forEach { if (!it.isRecycled) it.recycle() } }
    }

    if (pages.isEmpty()) {
        EmptyCollectionView(icon = Icons.Outlined.Description, title = file.name, subtitle = "Could not render PDF preview.", actionLabel = "Share PDF", onAction = onShare)
    } else {
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            pages.forEachIndexed { idx, bmp ->
                Surface(shape = RoundedCornerShape(12.dp), tonalElevation = 2.dp) {
                    Image(bitmap = bmp.asImageBitmap(), contentDescription = "PDF page ${idx + 1}", contentScale = ContentScale.FillWidth, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}
