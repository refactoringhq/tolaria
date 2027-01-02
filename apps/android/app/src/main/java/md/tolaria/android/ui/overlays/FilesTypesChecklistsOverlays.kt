package md.tolaria.android.ui.overlays

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.EmptyCollectionView
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.PrototypeChromeBar
import md.tolaria.android.ui.components.PrototypeModalHost
import md.tolaria.android.ui.components.PrototypeToggleSwitch
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.editor.NativePdfViewer
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaIcons
import java.io.File

/**
 * Pixel-perfect Checklists screen matching `proof-tasks.png`!
 */
@Composable
fun ChecklistsSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val notes = state.snapshot?.notes.orEmpty().filter { it.isMarkdown && !it.archived }
    val groupedTasks = remember(notes) {
        notes.mapNotNull { note ->
            val tasks = TaskCheckboxEditor.extractTasks(note.rawContent.orEmpty())
            if (tasks.isEmpty()) null else note to tasks
        }
    }
    val totalTasks = groupedTasks.sumOf { it.second.size }
    val completedTasks = groupedTasks.sumOf { pair -> pair.second.count { it.completed } }
    val visibleGroups = remember(groupedTasks, state.showCompletedTasks) {
        groupedTasks.mapNotNull { (note, tasks) ->
            val filtered = if (state.showCompletedTasks) tasks else tasks.filterNot { it.completed }
            if (filtered.isEmpty()) null else note to filtered
        }
    }
    val progress = if (totalTasks > 0) completedTasks.toFloat() / totalTasks.toFloat() else 0f

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Checklists", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (totalTasks == 0) {
                EmptyCollectionView(
                    icon = PhosphorIcons.ListChecks,
                    title = "No checklists yet",
                    subtitle = "Add a checklist item in any note and it will appear right here.",
                )
            } else {
                // Progress meter matching `.task-meter` in `proof-tasks.png`
                Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 2.dp)) {
                    Text(
                        text = "$completedTasks of $totalTasks completed",
                        fontFamily = InterTightFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 21.sp,
                        color = ext.textHeading,
                    )
                    Spacer(Modifier.height(8.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(CircleShape)
                            .background(ext.well),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(progress.coerceIn(0f, 1f))
                                .height(6.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary),
                        )
                    }
                }

                // Show completed toggle card
                GroupedCardContainer {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .defaultMinSize(minHeight = 54.dp)
                            .padding(horizontal = 16.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "Show completed",
                            style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                            color = ext.textHeading,
                            modifier = Modifier.weight(1f),
                        )
                        PrototypeToggleSwitch(
                            checked = state.showCompletedTasks,
                            onCheckedChange = { viewModel.toggleShowCompletedTasks() },
                        )
                    }
                }

                if (visibleGroups.isEmpty()) {
                    EmptyCollectionView(
                        icon = PhosphorIcons.CheckCircle,
                        title = "All caught up",
                        subtitle = "Every checklist item in this vault is done.",
                    )
                } else {
                    visibleGroups.forEach { (note, tasks) ->
                        GroupedCardContainer {
                            // Note group header row
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .defaultMinSize(minHeight = 52.dp)
                                    .clickable {
                                        viewModel.closeAllOverlays()
                                        viewModel.openNote(note.id)
                                    }
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(
                                    imageVector = TolariaIcons.forIconOrType(note.icon, note.type),
                                    contentDescription = null,
                                    tint = ext.toneInk(note.typeTone),
                                    modifier = Modifier.size(20.dp),
                                )
                                Text(
                                    text = note.title,
                                    style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                                    color = ext.textHeading,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Icon(
                                    imageVector = PhosphorIcons.CaretRight,
                                    contentDescription = "Open ${note.title}",
                                    tint = ext.textFaint,
                                    modifier = Modifier.size(16.dp),
                                )
                            }

                            tasks.forEach { task ->
                                GroupedCardDivider()
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .defaultMinSize(minHeight = 50.dp)
                                        .clickable { viewModel.toggleTaskInNote(note.id, task.bodyLineIndex) }
                                        .padding(horizontal = 16.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Icon(
                                        imageVector = if (task.completed) PhosphorIcons.CheckCircle else PhosphorIcons.Circle,
                                        contentDescription = if (task.completed) "Completed" else "Incomplete",
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(22.dp),
                                    )
                                    Text(
                                        text = task.text,
                                        style = MaterialTheme.typography.bodyLarge.copy(
                                            fontSize = 15.sp,
                                            textDecoration = if (task.completed) TextDecoration.LineThrough else TextDecoration.None,
                                        ),
                                        color = if (task.completed) ext.textSecondary else ext.textHeading,
                                        modifier = Modifier.weight(1f),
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

/**
 * Files & Folders Browser (`files.js`), Folder Contents, Dark Lightbox File Preview, File Details, and Markdown Import!
 */
@Composable
fun FilesBrowserSheet(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onPickMarkdownFiles: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val folders = snapshot.folderPaths
    val attachments = remember(snapshot.notes) { snapshot.notes.filter { !it.isMarkdown } }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Files",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.ImportMarkdown) }) {
                    Text("Import")
                }
            },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SectionHeadingLabel(text = "Folders")
            GroupedCardContainer {
                if (folders.isEmpty()) {
                    PrototypeChoiceRow(
                        title = "New folder",
                        subtitle = "Group notes and attachments inside this vault",
                        icon = PhosphorIcons.FolderPlus,
                        iconTint = MaterialTheme.colorScheme.primary,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.FolderCreate(null)) },
                    )
                } else {
                    folders.forEachIndexed { idx, folder ->
                        if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                        val count = snapshot.notes.count { it.folderPath == folder || it.folderPath.startsWith("$folder/") }
                        PrototypeChoiceRow(
                            title = folder,
                            value = "$count",
                            icon = PhosphorIcons.Folder,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.FolderContents(folder)) },
                        )
                    }
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "New folder",
                        icon = PhosphorIcons.FolderPlus,
                        iconTint = MaterialTheme.colorScheme.primary,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.FolderCreate(null)) },
                    )
                }
            }

            SectionHeadingLabel(text = "Attachments (${attachments.size})")
            if (attachments.isEmpty()) {
                GroupedCardContainer {
                    PrototypeChoiceRow(
                        title = "No attachments yet",
                        subtitle = "Photos, PDFs, and files stored in this vault appear here.",
                        icon = PhosphorIcons.Files,
                    )
                }
            } else {
                GroupedCardContainer {
                    attachments.forEachIndexed { idx, fileNote ->
                        if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                        PrototypeChoiceRow(
                            title = fileNote.filename,
                            subtitle = fileNote.relativePath,
                            icon = if (fileNote.filename.endsWith(".pdf", true)) PhosphorIcons.FileText else PhosphorIcons.Image,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.FilePreview(fileNote.relativePath)) },
                        )
                    }
                }
            }

            SectionHeadingLabel(text = "Import")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Import Markdown files",
                    subtitle = "Add .md files from Android storage into your vault",
                    icon = PhosphorIcons.FileMd,
                    iconTint = MaterialTheme.colorScheme.primary,
                    showChevron = true,
                    onClick = onPickMarkdownFiles,
                )
            }
        }
    }
}

@Composable
fun FolderContentsSheet(folderPath: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val items = remember(snapshot.notes, folderPath) {
        snapshot.notes.filter { it.folderPath == folderPath }
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = folderPath.substringAfterLast('/'),
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.FolderRename(folderPath)) }) { Text("Rename") }
            },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (items.isEmpty()) {
                EmptyCollectionView(
                    icon = PhosphorIcons.FolderOpen,
                    title = "Folder is empty",
                    subtitle = "Notes and attachments moved into $folderPath appear here.",
                )
            } else {
                GroupedCardContainer {
                    items.forEachIndexed { idx, item ->
                        if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                        PrototypeChoiceRow(
                            title = item.title,
                            subtitle = item.filename,
                            icon = if (item.isMarkdown) TolariaIcons.forIconOrType(item.icon, item.type) else PhosphorIcons.FileText,
                            iconTint = if (item.isMarkdown) ext.toneInk(item.typeTone) else ext.textSecondary,
                            showChevron = true,
                            onClick = {
                                if (item.isMarkdown) {
                                    viewModel.closeAllOverlays()
                                    viewModel.openNote(item.id)
                                } else {
                                    viewModel.pushOverlay(ActiveOverlay.FilePreview(item.relativePath))
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun FilePreviewSheet(
    relativePath: String,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val vaultRoot = remember(state.catalog.activeSummary()?.id) { viewModel.vaultRootForCurrent() }
    val file = remember(vaultRoot, relativePath) { vaultRoot?.let { File(it, relativePath) } }
    val extName = relativePath.substringAfterLast('.', "").lowercase()
    var zoom by remember { mutableFloatStateOf(1f) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF141416))
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            Row(
                modifier = Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = { viewModel.popOverlay() }, modifier = Modifier.size(44.dp)) {
                    Icon(PhosphorIcons.ArrowLeft, contentDescription = "Back", tint = Color.White, modifier = Modifier.size(21.dp))
                }
                Text(
                    text = relativePath.substringAfterLast('/'),
                    style = MaterialTheme.typography.titleMedium,
                    color = Color.White,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (extName in setOf("png", "jpg", "jpeg", "webp", "gif")) {
                    IconButton(onClick = { zoom = if (zoom > 1.2f) 1f else 2f }, modifier = Modifier.size(44.dp)) {
                        Icon(
                            if (zoom > 1.2f) PhosphorIcons.MagnifyingGlassMinus else PhosphorIcons.MagnifyingGlass,
                            contentDescription = "Zoom",
                            tint = Color.White,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }

            Box(modifier = Modifier.weight(1f).fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                when {
                    extName in setOf("png", "jpg", "jpeg", "webp", "gif") && file != null && file.exists() -> {
                        AsyncImage(
                            model = file,
                            contentDescription = file.name,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer { scaleX = zoom; scaleY = zoom }
                                .clickable { zoom = if (zoom > 1.2f) 1f else 2f },
                        )
                    }
                    extName == "pdf" && file != null && file.exists() -> {
                        NativePdfViewer(file = file, onShare = {})
                    }
                    else -> {
                        Text(
                            text = file?.takeIf { it.exists() }?.readText()?.take(4000) ?: "Preview unavailable for $relativePath",
                            color = Color.White.copy(alpha = 0.86f),
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun FileDetailsSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val vaultRoot = remember(state.catalog.activeSummary()?.id) { viewModel.vaultRootForCurrent() }
    val file = remember(vaultRoot, note.relativePath) { vaultRoot?.let { File(it, note.relativePath) } }
    val body = remember(note.rawContent) { FrontmatterParser.parse(note.rawContent.orEmpty()).body }
    val wordCount = remember(body) { body.split(Regex("\\s+")).count { it.isNotBlank() } }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "File details", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                PrototypeChoiceRow(title = "Filename", value = note.filename)
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Location", value = note.folderPath.ifBlank { "Vault root" })
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Size", value = "${((file?.length() ?: note.rawContent.orEmpty().length.toLong()) / 1024.0).let { "%.1f KB".format(it.coerceAtLeast(0.1)) }}")
                if (note.isMarkdown) {
                    GroupedCardDivider(startIndent = 16.dp)
                    PrototypeChoiceRow(title = "Words", value = wordCount.toString())
                }
                GroupedCardDivider(startIndent = 16.dp)
                PrototypeChoiceRow(title = "Modified", value = formatRowTimestamp(note.modifiedAt).ifBlank { "—" })
            }
        }
    }
}

@Composable
fun ImportMarkdownSheet(viewModel: TolariaViewModel, onPickMarkdownFiles: () -> Unit) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Import Markdown", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            EmptyCollectionView(
                icon = PhosphorIcons.FileMd,
                title = "Bring your Markdown notes",
                subtitle = "Select one or more .md files from your device. Existing files are never overwritten without confirmation.",
                actionLabel = "Choose Markdown files",
                onAction = onPickMarkdownFiles,
            )
        }
    }
}

@Composable
fun ImportPausedSheet(viewModel: TolariaViewModel) {
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Import paused", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Import was paused because storage ran low or access changed. You can retry when ready.", style = MaterialTheme.typography.bodyMedium, color = LocalTolariaColors.current.textSecondary)
            Button(onClick = { viewModel.popOverlay() }, shape = RoundedCornerShape(24.dp), modifier = Modifier.fillMaxWidth()) { Text("OK") }
        }
    }
}

@Composable
fun ImportReviewSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val selectedCount = state.pendingImportFiles.count { it.selected }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Review import", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                state.pendingImportFiles.forEachIndexed { idx, draft ->
                    if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                    PrototypeChoiceRow(
                        title = draft.filename,
                        subtitle = if (draft.alreadyExists) "Name exists — will save with a copy suffix" else "Ready to import",
                        icon = if (draft.selected) PhosphorIcons.CheckCircle else PhosphorIcons.Circle,
                        iconTint = if (draft.selected) MaterialTheme.colorScheme.primary else ext.textFaint,
                        onClick = { viewModel.toggleImportDraft(draft.id) },
                    )
                }
            }
            Button(
                onClick = { viewModel.commitPendingImport() },
                enabled = selectedCount > 0,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text("Import $selectedCount ${if (selectedCount == 1) "file" else "files"}")
            }
        }
    }
}

/**
 * Manage Types, upgraded Type Editor (live 54dp preview header, 12-icon grid, 6-color swatches, defaults), and Remove Type Confirm (`types.js`).
 */
@Composable
fun ManageTypesSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val types = remember(snapshot.typeDefinitions) {
        snapshot.typeDefinitions.values.sortedWith(compareBy({ it.order ?: Int.MAX_VALUE }, { it.name.lowercase() }))
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Manage types",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.TypeEditor(null)) }) { Text("+ New") }
            },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                types.forEachIndexed { idx, typeDef ->
                    if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                    val noteCount = snapshot.notes.count {
                        it.isMarkdown && !it.archived && NoteLibraryEngine.canonicalTypeMatches(it.type, typeDef.name)
                    }
                    PrototypeChoiceRow(
                        title = typeDef.name,
                        subtitle = "$noteCount ${if (noteCount == 1) "note" else "notes"}",
                        icon = TolariaIcons.forIconOrType(typeDef.icon, typeDef.name),
                        iconTint = ext.toneInk(typeDef.tone ?: Tone.BLUE),
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.TypeEditor(typeDef.name)) },
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TypeDefinitionEditorSheet(editingTypeName: String?, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val existing = editingTypeName?.let { state.snapshot?.typeDefinitions?.get(it) }
    var name by remember(editingTypeName) { mutableStateOf(existing?.name ?: "") }
    var iconName by remember(editingTypeName) { mutableStateOf(existing?.icon ?: "note") }
    var tone by remember(editingTypeName) { mutableStateOf(existing?.tone ?: Tone.BLUE) }
    var visible by remember(editingTypeName) { mutableStateOf(existing?.visible ?: true) }
    val sixTones = listOf(Tone.BLUE, Tone.ORANGE, Tone.GREEN, Tone.PURPLE, Tone.RED, Tone.YELLOW)

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = if (existing == null) "New type" else "Edit ${existing.name}",
            onBack = { viewModel.popOverlay() },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Live 54dp preview header
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(54.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(ext.toneContainer(tone)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            imageVector = TolariaIcons.forIconOrType(iconName, name.ifBlank { "Note" }),
                            contentDescription = null,
                            tint = ext.toneInk(tone),
                            modifier = Modifier.size(28.dp),
                        )
                    }
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = name.ifBlank { "Type name" },
                            style = MaterialTheme.typography.titleLarge,
                            color = ext.textHeading,
                        )
                        Text("Used for note icons, chips, and views", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                    }
                }
            }

            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Name") },
                singleLine = true,
                enabled = existing == null,
                modifier = Modifier.fillMaxWidth(),
            )

            // 12-icon grid (2 rows of 6)
            SectionHeadingLabel(text = "Icon")
            GroupedCardContainer {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TolariaIcons.prototypeTypeIcons.chunked(6).forEach { rowIcons ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
                            rowIcons.forEach { (id, label) ->
                                val selected = iconName == id
                                Box(
                                    modifier = Modifier
                                        .size(44.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(if (selected) ext.toneContainer(tone) else ext.well)
                                        .clickable { iconName = id },
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(
                                        imageVector = TolariaIcons.forIconOrType(id, label),
                                        contentDescription = label,
                                        tint = if (selected) ext.toneInk(tone) else ext.textSecondary,
                                        modifier = Modifier.size(20.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // 6-color swatch grid
            SectionHeadingLabel(text = "Color")
            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(14.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                ) {
                    sixTones.forEach { t ->
                        val selected = tone == t
                        Box(
                            modifier = Modifier
                                .size(38.dp)
                                .clip(CircleShape)
                                .border(
                                    width = if (selected) 2.5.dp else 0.dp,
                                    color = if (selected) ext.toneInk(t) else Color.Transparent,
                                    shape = CircleShape,
                                )
                                .padding(4.dp)
                                .clip(CircleShape)
                                .background(ext.toneInk(t))
                                .clickable { tone = t },
                        )
                    }
                }
            }

            GroupedCardContainer {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Show in navigation", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeToggleSwitch(checked = visible, onCheckedChange = { visible = it })
                }
            }

            Button(
                onClick = {
                    val clean = name.trim()
                    if (clean.isNotEmpty()) {
                        if (existing == null) {
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.CreateTypeDefinition(clean), "Created Type $clean")
                        }
                        viewModel.applyWorkspaceEdit(
                            WorkspaceEdit.UpdateTypeDefinition(
                                clean,
                                TypeDefinitionPatch(icon = iconName, color = tone.name.lowercase(), visible = visible),
                            ),
                            if (existing != null) "Updated Type $clean" else null,
                        )
                        viewModel.popOverlay()
                    }
                },
                enabled = name.isNotBlank(),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text(if (existing == null) "Create type" else "Save changes")
            }

            if (existing != null && !existing.name.equals("Note", ignoreCase = true)) {
                TextButton(
                    onClick = { viewModel.pushOverlay(ActiveOverlay.RemoveTypeConfirm(existing.name)) },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Remove type", color = ext.errorText)
                }
            }
        }
    }
}

@Composable
fun RemoveTypeConfirmSheet(typeName: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val affected = remember(state.snapshot?.notes, typeName) {
        state.snapshot?.notes.orEmpty().filter { NoteLibraryEngine.canonicalTypeMatches(it.type, typeName) }
    }
    var replacement by remember { mutableStateOf("Note") }
    val choices = (listOf("Note") + state.snapshot?.typeDefinitions?.keys.orEmpty().filterNot { it.equals(typeName, true) }).distinct()

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Remove $typeName?", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = if (affected.isEmpty()) "No notes currently use this type."
                else "${affected.size} ${if (affected.size == 1) "note uses" else "notes use"} $typeName. Choose a replacement type before removing it.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )
            if (affected.isNotEmpty()) {
                GroupedCardContainer {
                    choices.take(5).forEachIndexed { idx, c ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        PrototypeChoiceRow(
                            title = c,
                            selectedCheck = replacement == c,
                            onClick = { replacement = c },
                        )
                    }
                }
            }
            Button(
                onClick = {
                    val edits = affected.map { WorkspaceEdit.ChangeNoteType(it.id, replacement) } +
                        WorkspaceEdit.DeleteTypeDefinition(typeName)
                    viewModel.applyWorkspaceEdit(WorkspaceEdit.BulkEdit(edits), "Removed type $typeName")
                    viewModel.popOverlay()
                    viewModel.popOverlay()
                },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) {
                Text("Remove type")
            }
        }
    }
}

/**
 * Bulk Edit Fields sheet (Status / Type / Folder across selected notes).
 */
@Composable
fun BulkEditFieldsSheet(selectedField: String?, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var activeField by remember(selectedField) { mutableStateOf(selectedField) }
    val count = state.bulkSelectedIds.size

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = when (activeField) {
                "type" -> "Set type ($count)"
                "status" -> "Set status ($count)"
                "folder" -> "Move to folder ($count)"
                else -> "Edit fields ($count)"
            },
            onBack = if (activeField != null) { { activeField = null } } else null,
            onClose = if (activeField == null) { { viewModel.popOverlay() } } else null,
        )
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
        ) {
            GroupedCardContainer {
                when (activeField) {
                    null -> {
                        PrototypeChoiceRow(title = "Type", icon = PhosphorIcons.Tag, showChevron = true, onClick = { activeField = "type" })
                        GroupedCardDivider(startIndent = 50.dp)
                        PrototypeChoiceRow(title = "Status", icon = PhosphorIcons.CheckCircle, showChevron = true, onClick = { activeField = "status" })
                        GroupedCardDivider(startIndent = 50.dp)
                        PrototypeChoiceRow(title = "Folder", icon = PhosphorIcons.Folder, showChevron = true, onClick = { activeField = "folder" })
                    }
                    "status" -> {
                        listOf("Draft", "In progress", "Done").forEachIndexed { idx, s ->
                            if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                            PrototypeChoiceRow(title = s, onClick = { viewModel.applyBulkFieldUpdate("status", s) })
                        }
                    }
                    "type" -> {
                        val types = (state.snapshot?.typeDefinitions?.keys.orEmpty() + listOf("Note", "Meeting", "Project", "Book", "Place")).distinct().sorted()
                        types.forEachIndexed { idx, t ->
                            if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                            PrototypeChoiceRow(title = t, onClick = { viewModel.applyBulkFieldUpdate("type", t) })
                        }
                    }
                    "folder" -> {
                        val folders = listOf("") + state.snapshot?.folderPaths.orEmpty()
                        folders.distinct().forEachIndexed { idx, f ->
                            if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                            PrototypeChoiceRow(title = f.ifBlank { "Inbox" }, onClick = { viewModel.applyBulkFieldUpdate("folder", f) })
                        }
                    }
                }
            }
        }
    }
}

/**
 * Trash Inspect & Purge Confirm sheets (`TrashStore`).
 */
@Composable
fun TrashInspectSheet(trashedId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val item = state.trashedNotes.firstOrNull { it.id == trashedId } ?: return

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = item.title, onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(item.originalRelativePath, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                    Text(item.snippet.ifBlank { "No text preview available." }, style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                }
            }
            Button(
                onClick = { viewModel.restoreTrashedNote(item.id) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) {
                Text("Restore note")
            }
            TextButton(
                onClick = { viewModel.pushOverlay(ActiveOverlay.TrashPurgeConfirm(item.id)) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Delete permanently", color = ext.errorText)
            }
        }
    }
}

@Composable
fun TrashPurgeConfirmSheet(trashedId: String?, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val isSingle = trashedId != null
    val item = trashedId?.let { id -> state.trashedNotes.firstOrNull { it.id == id } }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = if (isSingle) "Delete this note?" else "Empty trash?",
            onClose = { viewModel.popOverlay() },
        )
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                text = if (isSingle) "\"${item?.title ?: "This note"}\" will be permanently deleted from disk and cannot be undone."
                else "All ${state.trashedNotes.size} deleted notes will be permanently removed from disk.",
                style = MaterialTheme.typography.bodyMedium,
                color = ext.textSecondary,
            )
            Button(
                onClick = {
                    if (trashedId != null) viewModel.purgeTrashedNote(trashedId)
                    else viewModel.emptyTrash()
                },
                colors = ButtonDefaults.buttonColors(containerColor = ext.errorText, contentColor = Color.White),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) {
                Text(if (isSingle) "Delete permanently" else "Empty trash")
            }
            OutlinedButton(
                onClick = { viewModel.popOverlay() },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) {
                Text("Cancel")
            }
        }
    }
}
