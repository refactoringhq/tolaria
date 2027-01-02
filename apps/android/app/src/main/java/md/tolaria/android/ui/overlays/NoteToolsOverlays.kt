package md.tolaria.android.ui.overlays

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.library.DeepLinkCodec
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.markdown.EditorFindEngine
import md.tolaria.android.core.markdown.FormatAction
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.core.markdown.TableOfContentsBuilder
import md.tolaria.android.core.storage.DiffLineKind
import md.tolaria.android.core.storage.MarkdownLineDiff
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.Tone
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
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TolariaIcons

private data class BuiltinTemplate(
    val id: String,
    val title: String,
    val subtitle: String,
    val type: String,
    val tone: Tone,
    val folder: String?,
    val body: String,
)

private val BUILTIN_TEMPLATES = listOf(
    BuiltinTemplate(
        id = "meeting",
        title = "Meeting notes",
        subtitle = "Agenda, decisions, next steps",
        type = "Meeting",
        tone = Tone.ORANGE,
        folder = "Work",
        body = "# Meeting notes\n\n## Agenda\n- Key discussion topic\n\n## Decisions\n- Decision summary\n\n## Next steps\n- [ ] Follow up with team\n",
    ),
    BuiltinTemplate(
        id = "project",
        title = "Project brief",
        subtitle = "Goal, scope, milestones",
        type = "Project",
        tone = Tone.BLUE,
        folder = "Work",
        body = "# Project brief\n\n## Goal\nDescribe the outcome this project unlocks.\n\n## Milestones\n- [ ] Scope review\n- [ ] First prototype\n- [ ] Launch checklist\n",
    ),
    BuiltinTemplate(
        id = "book",
        title = "Book notes",
        subtitle = "Highlights and key ideas",
        type = "Book",
        tone = Tone.RED,
        folder = "Writing",
        body = "# Book notes\n\n## Core idea\nWhat stood out most while reading.\n\n## Quotes\n> Add a memorable passage here.\n",
    ),
    BuiltinTemplate(
        id = "weekly",
        title = "Weekly review",
        subtitle = "Wins, reflections, priorities",
        type = "Note",
        tone = Tone.GREEN,
        folder = null,
        body = "# Weekly review\n\n## Highlights\n- What went well this week\n\n## Next week\n- [ ] Top priority\n",
    ),
    BuiltinTemplate(
        id = "trip",
        title = "Trip plan",
        subtitle = "Route, stays, packing list",
        type = "Place",
        tone = Tone.TEAL,
        folder = null,
        body = "# Trip plan\n\n## Route\nTrain times, stops, and reservations.\n\n## Packing list\n- [ ] Passport & tickets\n- [ ] Camera\n",
    ),
    BuiltinTemplate(
        id = "essay",
        title = "Essay draft",
        subtitle = "Thesis, outline, closing",
        type = "Essay",
        tone = Tone.PURPLE,
        folder = "Writing",
        body = "# Essay draft\n\n## Thesis\nStart with the single sentence the piece proves.\n\n## Draft\nWrite freely and edit later.\n",
    ),
)

/**
 * Prototype Note Actions sheet (4-card quick grid Edit / Move / Duplicate / Share + 3 grouped lists).
 */
@Composable
fun NoteActionsSheet(
    noteId: String,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onShareNote: (Note) -> Unit,
    onExportPdf: (Note) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val clipboard = LocalClipboardManager.current

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = note.title, onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 14.dp, end = 14.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // 4-card Quick Action Grid matching `.note-quick`
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                QuickActionTile(
                    icon = PhosphorIcons.PencilSimple,
                    label = "Edit",
                    modifier = Modifier.weight(1f),
                    onClick = {
                        viewModel.popOverlay()
                        viewModel.setEditorMode(EditorViewMode.RICH)
                        viewModel.startEditing()
                    },
                )
                QuickActionTile(
                    icon = PhosphorIcons.Folder,
                    label = "Move",
                    modifier = Modifier.weight(1f),
                    onClick = { viewModel.pushOverlay(ActiveOverlay.MoveNote(note.id)) },
                )
                QuickActionTile(
                    icon = PhosphorIcons.Copy,
                    label = "Duplicate",
                    modifier = Modifier.weight(1f),
                    onClick = {
                        viewModel.popOverlay()
                        viewModel.duplicateSelectedNote()
                    },
                )
                QuickActionTile(
                    icon = PhosphorIcons.ShareNetwork,
                    label = "Share",
                    modifier = Modifier.weight(1f),
                    onClick = { viewModel.pushOverlay(ActiveOverlay.ShareCopy(note.id)) },
                )
            }

            // Group 1: Reading, Navigation & Tools
            GroupedCardContainer {
                if (note.isMarkdown) {
                    PrototypeChoiceRow(
                        title = "Find & replace",
                        icon = PhosphorIcons.MagnifyingGlass,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.FindReplace) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Outline",
                        icon = PhosphorIcons.ListBullets,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.Outline) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Links & backlinks",
                        icon = PhosphorIcons.ShareNetwork,
                        showChevron = true,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.Neighborhood(note.id)) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Version history",
                        icon = PhosphorIcons.ClockCounterClockwise,
                        showChevron = true,
                        onClick = { viewModel.openVersionHistory(note.id) },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = if (state.editor.mode == EditorViewMode.RAW) "Switch to Rich view" else "Edit raw Markdown",
                        icon = PhosphorIcons.Code,
                        onClick = {
                            viewModel.popOverlay()
                            viewModel.setEditorMode(
                                if (state.editor.mode == EditorViewMode.RAW) EditorViewMode.RICH else EditorViewMode.RAW,
                            )
                        },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = if (state.editor.mode == EditorViewMode.READ) "Exit read-only" else "Read-only mode",
                        icon = PhosphorIcons.BookOpen,
                        onClick = {
                            viewModel.popOverlay()
                            viewModel.setEditorMode(
                                if (state.editor.mode == EditorViewMode.READ) EditorViewMode.RICH else EditorViewMode.READ,
                            )
                        },
                    )
                }
            }

            // Group 2: Organization, Sharing & Details
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Share a link",
                    subtitle = if (state.publishedLinks[note.id]?.active == true) "Active link" else "Publish a read-only web snapshot",
                    icon = PhosphorIcons.GlobeSimple,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.PublishLink(note.id)) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = if (note.organized) "Move back to Inbox" else "Mark organized",
                    icon = PhosphorIcons.CheckCircle,
                    onClick = {
                        viewModel.popOverlay()
                        viewModel.applyWorkspaceEdit(
                            WorkspaceEdit.SetOrganized(note.id, !note.organized),
                            if (note.organized) "Moved to Inbox" else "Marked organized",
                        )
                    },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = if (note.archived) "Restore from Archive" else "Archive note",
                    icon = PhosphorIcons.Archive,
                    onClick = {
                        viewModel.popOverlay()
                        viewModel.applyWorkspaceEdit(
                            WorkspaceEdit.SetArchived(note.id, !note.archived),
                            if (note.archived) "Restored" else "Archived",
                        )
                    },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Rename file",
                    icon = PhosphorIcons.PencilSimple,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.RenameNote(note.id)) },
                )
                if (note.isMarkdown) {
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Export as PDF",
                        icon = PhosphorIcons.FileArrowDown,
                        onClick = {
                            viewModel.popOverlay()
                            onExportPdf(note)
                        },
                    )
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Copy Tolaria link",
                        icon = PhosphorIcons.LinkSimple,
                        onClick = {
                            val active = state.catalog.activeSummary()
                            val link = DeepLinkCodec.buildForNote(note, active?.alias, active?.label ?: "vault")
                            if (link != null) {
                                clipboard.setText(AnnotatedString(link))
                                viewModel.showSnackbar("Copied Tolaria link")
                            }
                            viewModel.popOverlay()
                        },
                    )
                }
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "File details",
                    icon = PhosphorIcons.Info,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.FileDetails(note.id)) },
                )
            }

            // Group 3: Destructive Move to Trash
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Move to Recently deleted",
                    icon = PhosphorIcons.Trash,
                    destructive = true,
                    onClick = {
                        viewModel.popOverlay()
                        viewModel.moveNotesToTrash(listOf(note.id))
                        viewModel.closePhoneEditorToList()
                    },
                )
            }
        }
    }
}

@Composable
private fun QuickActionTile(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(16.dp),
        color = ext.tile,
        modifier = modifier.height(74.dp),
    ) {
        Column(
            modifier = Modifier.padding(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(22.dp),
            )
            Spacer(Modifier.height(6.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.5.sp, fontWeight = FontWeight.Medium),
                color = ext.textHeading,
                maxLines = 1,
            )
        }
    }
}

/**
 * Create from Template 2-column grid with tilted mini-page thumbnails (`note-tools.js`).
 */
@Composable
fun CreateFromTemplateSheet(viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "New from template", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            BUILTIN_TEMPLATES.chunked(2).forEach { pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    pair.forEach { tpl ->
                        Surface(
                            onClick = { viewModel.pushOverlay(ActiveOverlay.UseTemplate(tpl.id)) },
                            shape = RoundedCornerShape(18.dp),
                            color = ext.tile,
                            modifier = Modifier.weight(1f),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(62.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(ext.toneContainer(tpl.tone)),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Surface(
                                        modifier = Modifier.size(width = 42.dp, height = 48.dp).rotate(-5f),
                                        shape = RoundedCornerShape(7.dp),
                                        color = ext.tile,
                                        shadowElevation = 2.dp,
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                imageVector = TolariaIcons.forIconOrType(null, tpl.type),
                                                contentDescription = null,
                                                tint = ext.toneInk(tpl.tone),
                                                modifier = Modifier.size(20.dp),
                                            )
                                        }
                                    }
                                }
                                Text(tpl.title, style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.sp), color = ext.textHeading, maxLines = 1)
                                Text(tpl.subtitle, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary, maxLines = 2)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun UseTemplateSheet(templateId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val tpl = BUILTIN_TEMPLATES.firstOrNull { it.id == templateId } ?: BUILTIN_TEMPLATES.first()
    var title by remember(tpl) { mutableStateOf(tpl.title) }
    var folder by remember(tpl) { mutableStateOf(tpl.folder.orEmpty()) }
    val folders = listOf("") + state.snapshot?.folderPaths.orEmpty()

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Use template", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("Note title") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            SectionHeadingLabel(text = "Folder", modifier = Modifier.padding(start = 4.dp, top = 2.dp))
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                folders.distinct().forEach { f ->
                    val active = folder == f
                    Surface(
                        onClick = { folder = f },
                        shape = RoundedCornerShape(10.dp),
                        color = if (active) MaterialTheme.colorScheme.primaryContainer else ext.tile,
                    ) {
                        Text(
                            text = f.ifBlank { "Inbox" },
                            style = MaterialTheme.typography.labelLarge,
                            color = if (active) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        )
                    }
                }
            }
            GroupedCardContainer {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Preview", style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                    Text(tpl.body.trim(), style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
                }
            }
            Button(
                onClick = {
                    val cleanTitle = title.trim().ifBlank { tpl.title }
                    val updatedBody = tpl.body.replaceFirst(Regex("^# .+"), "# $cleanTitle")
                    viewModel.createNoteFromTemplate(cleanTitle, tpl.type, updatedBody, folder.ifBlank { null })
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text("Create note", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold))
            }
        }
    }
}

/**
 * Real Android ACTION_SEND Incoming Capture sheet ("Save to Tolaria").
 */
@Composable
fun IncomingCaptureSheet(
    overlay: ActiveOverlay.IncomingCapture,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    var captureMode by remember { mutableStateOf(if (overlay.isLink) "link" else "text") }
    var destination by remember { mutableStateOf("new") }
    var title by remember(overlay) { mutableStateOf(overlay.initialTitle.ifBlank { "Captured note" }) }
    var body by remember(overlay) { mutableStateOf(overlay.initialText) }
    var targetNoteId by remember(state.snapshot) { mutableStateOf(state.snapshot?.notes?.firstOrNull { it.isMarkdown }?.id) }
    val markdownNotes = remember(state.snapshot) { state.snapshot?.notes?.filter { it.isMarkdown }.orEmpty().take(6) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Save to Tolaria", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PrototypeSegmentRow(
                options = listOf("text" to "Text clip", "link" to "Web link"),
                selected = captureMode,
                onSelect = { captureMode = it },
            )
            PrototypeSegmentRow(
                options = listOf("new" to "New in Inbox", "append" to "Append to note"),
                selected = destination,
                onSelect = { destination = it },
            )
            if (destination == "new") {
                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Title") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                GroupedCardContainer {
                    markdownNotes.forEachIndexed { idx, n ->
                        if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                        PrototypeChoiceRow(
                            title = n.title,
                            icon = TolariaIcons.forIconOrType(n.icon, n.type),
                            iconTint = ext.toneInk(n.typeTone),
                            selectedCheck = targetNoteId == n.id,
                            onClick = { targetNoteId = n.id },
                        )
                    }
                }
            }
            OutlinedTextField(
                value = body,
                onValueChange = { body = it },
                label = { Text(if (captureMode == "link") "URL or excerpt" else "Content") },
                minLines = 3,
                maxLines = 6,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = {
                    viewModel.saveIncomingCapture(
                        title = title.trim(),
                        text = body.trim(),
                        appendToNoteId = if (destination == "append") targetNoteId else null,
                    )
                },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(50.dp),
            ) {
                Text(if (destination == "append") "Append to note" else "Save to Inbox")
            }
        }
    }
}

/**
 * Insert Block / Slash Palette Sheet (`blocks.js` 19 block actions + search).
 */
@Composable
fun InsertBlockSheet(prefix: String, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    var query by remember(prefix) { mutableStateOf(prefix) }
    val allBlocks = remember {
        listOf(
            Triple("Heading 1", "Large section title", FormatAction.HEADING1),
            Triple("Heading 2", "Collapsible section heading", FormatAction.HEADING2),
            Triple("Heading 3", "Sub-heading", FormatAction.HEADING3),
            Triple("Checklist", "Interactive task item", FormatAction.TASK_LIST),
            Triple("Bullet list", "Unordered list item", FormatAction.BULLET_LIST),
            Triple("Numbered list", "Ordered list item", FormatAction.ORDERED_LIST),
            Triple("Quote", "Callout blockquote", FormatAction.QUOTE),
            Triple("Divider", "Horizontal rule", FormatAction.DIVIDER),
            Triple("Code block", "Fenced monospace block", FormatAction.CODE_BLOCK),
            Triple("Table", "3-column Markdown table", FormatAction.TABLE),
            Triple("Mermaid diagram", "Flowchart / sequence diagram", FormatAction.MERMAID),
            Triple("Math equation", "LaTeX block expression", FormatAction.MATH_BLOCK),
            Triple("Whiteboard", "Interactive tldraw canvas", FormatAction.WHITEBOARD),
            Triple("Wikilink", "Link to another note", FormatAction.WIKILINK),
            Triple("Web link", "External hyperlink", FormatAction.LINK),
            Triple("Highlight", "Highlighted phrase", FormatAction.HIGHLIGHT),
            Triple("Inline code", "Monospace snippet", FormatAction.CODE),
        )
    }
    val filtered = remember(query) {
        val q = query.trim().lowercase()
        if (q.isEmpty()) allBlocks else allBlocks.filter { it.first.lowercase().contains(q) || it.second.lowercase().contains(q) }
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Insert block", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Filter blocks…") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                GroupedCardContainer {
                    filtered.forEachIndexed { idx, (label, subtitle, action) ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        PrototypeChoiceRow(
                            title = label,
                            subtitle = subtitle,
                            onClick = {
                                viewModel.popOverlay()
                                if (action == FormatAction.WIKILINK) {
                                    viewModel.pushOverlay(ActiveOverlay.LinkNotePicker())
                                } else {
                                    viewModel.applyFormatAction(action)
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}

/**
 * Link Note Picker (for inserting a [[wikilink]] OR picking a relationship target like `belongs_to`).
 */
@Composable
fun LinkNotePickerSheet(
    forRelationKey: String?,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val currentNote = state.selectedNote
    var query by remember { mutableStateOf("") }
    val candidates = remember(state.snapshot?.notes, query, currentNote?.id) {
        val base = state.snapshot?.notes.orEmpty().filter { it.isMarkdown && it.id != currentNote?.id }
        val q = query.trim().lowercase()
        if (q.isEmpty()) base.take(12)
        else base.filter { it.title.lowercase().contains(q) || it.type.lowercase().contains(q) }.take(12)
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = if (forRelationKey != null) "Link a note" else "Insert note link",
            onClose = { viewModel.popOverlay() },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Search or create a note…") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (candidates.isNotEmpty()) {
                    GroupedCardContainer {
                        candidates.forEachIndexed { idx, target ->
                            if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                            PrototypeChoiceRow(
                                title = target.title,
                                subtitle = target.type,
                                icon = TolariaIcons.forIconOrType(target.icon, target.type),
                                iconTint = ext.toneInk(target.typeTone),
                                onClick = {
                                    viewModel.popOverlay()
                                    if (forRelationKey != null && currentNote != null) {
                                        viewModel.applyWorkspaceEdit(
                                            WorkspaceEdit.AddRelationship(currentNote.id, forRelationKey, target.title, "[[${target.title}]]"),
                                            "Linked ${target.title}",
                                        )
                                    } else {
                                        viewModel.applyFormatAction(FormatAction.PASTE_PLAIN_TEXT, plainText = "[[${target.title}]]")
                                    }
                                },
                            )
                        }
                    }
                }
                val cleanQuery = query.trim()
                if (cleanQuery.isNotEmpty() && candidates.none { it.title.equals(cleanQuery, ignoreCase = true) }) {
                    Button(
                        onClick = {
                            viewModel.popOverlay()
                            if (forRelationKey != null && currentNote != null) {
                                viewModel.applyWorkspaceEdit(
                                    WorkspaceEdit.CreateRelationshipTarget(currentNote.id, forRelationKey, cleanQuery),
                                    "Created & linked $cleanQuery",
                                )
                            } else {
                                viewModel.applyFormatAction(FormatAction.PASTE_PLAIN_TEXT, plainText = "[[$cleanQuery]]")
                            }
                        },
                        shape = RoundedCornerShape(24.dp),
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) {
                        Text("Create & link \"$cleanQuery\"")
                    }
                }
            }
        }
    }
}

/**
 * Full-height Find & Replace sheet (`note-tools.js` with Aa, match count, prev/next, Replace/All, match list).
 */
@Composable
fun FindReplaceSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val ed = state.editor
    val snap = remember(ed.draftText, ed.findQuery, ed.findOptions, ed.activeFindIndex) {
        EditorFindEngine.search(ed.draftText, ed.findQuery, ed.findOptions, ed.activeFindIndex)
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Find & replace", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = ed.findQuery,
                        onValueChange = { viewModel.updateFindState(query = it, activeIndex = 0) },
                        label = { Text("Find in note") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = ed.replaceQuery,
                        onValueChange = { viewModel.updateFindState(replace = it) },
                        label = { Text("Replace with") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Surface(
                            onClick = { viewModel.updateFindState(options = ed.findOptions.copy(caseSensitive = !ed.findOptions.caseSensitive)) },
                            shape = RoundedCornerShape(10.dp),
                            color = if (ed.findOptions.caseSensitive) MaterialTheme.colorScheme.primaryContainer else ext.well,
                        ) {
                            Text(
                                text = "Aa",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = if (ed.findOptions.caseSensitive) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                        Surface(
                            onClick = { viewModel.updateFindState(options = ed.findOptions.copy(regex = !ed.findOptions.regex)) },
                            shape = RoundedCornerShape(10.dp),
                            color = if (ed.findOptions.regex) MaterialTheme.colorScheme.primaryContainer else ext.well,
                        ) {
                            Text(
                                text = ".*",
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                color = if (ed.findOptions.regex) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        Text(
                            text = if (snap.matchCount == 0) "No matches" else "${snap.activeIndex + 1} of ${snap.matchCount}",
                            style = MaterialTheme.typography.labelLarge,
                            color = ext.textSecondary,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            onClick = { viewModel.updateFindState(activeIndex = EditorFindEngine.nextIndex(snap.activeIndex, snap.matchCount, -1)) },
                            enabled = snap.matchCount > 0,
                            modifier = Modifier.weight(1f),
                        ) { Text("Previous") }
                        OutlinedButton(
                            onClick = { viewModel.updateFindState(activeIndex = EditorFindEngine.nextIndex(snap.activeIndex, snap.matchCount, 1)) },
                            enabled = snap.matchCount > 0,
                            modifier = Modifier.weight(1f),
                        ) { Text("Next") }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = { viewModel.replaceActiveFindMatch() },
                            enabled = snap.matchCount > 0,
                            modifier = Modifier.weight(1f),
                        ) { Text("Replace") }
                        Button(
                            onClick = { viewModel.replaceAllFindMatches() },
                            enabled = snap.matchCount > 0,
                            modifier = Modifier.weight(1f),
                        ) { Text("Replace all") }
                    }
                }
            }

            if (snap.matches.isNotEmpty()) {
                SectionHeadingLabel(text = "Matches (${snap.matchCount})")
                GroupedCardContainer {
                    snap.matches.take(20).forEachIndexed { idx, match ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        val snippetStart = (match.start - 24).coerceAtLeast(0)
                        val snippetEnd = (match.end + 36).coerceAtMost(ed.draftText.length)
                        val preview = ed.draftText.substring(snippetStart, snippetEnd).replace('\n', ' ')
                        PrototypeChoiceRow(
                            title = preview,
                            subtitle = "Match ${idx + 1}",
                            selectedCheck = idx == snap.activeIndex,
                            onClick = { viewModel.updateFindState(activeIndex = idx) },
                        )
                    }
                }
            }
        }
    }
}

/**
 * Outline sheet (`TableOfContentsBuilder` H1-H6 + jump to line + Add section heading).
 */
@Composable
fun NoteOutlineSheet(state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val items = remember(state.selectedNote?.title, state.editor.draftText) {
        val root = TableOfContentsBuilder.build(state.selectedNote?.title.orEmpty(), state.editor.draftText)
        TableOfContentsBuilder.flatten(root).drop(1)
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = "Outline",
            onClose = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.AddSectionHeading) }) {
                    Text("+ Heading")
                }
            },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (items.isEmpty()) {
                EmptyCollectionView(
                    icon = PhosphorIcons.ListBullets,
                    title = "No headings yet",
                    subtitle = "Add a section heading to jump quickly through long notes.",
                    actionLabel = "Add heading",
                    onAction = { viewModel.pushOverlay(ActiveOverlay.AddSectionHeading) },
                )
            } else {
                GroupedCardContainer {
                    items.forEachIndexed { idx, entry ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 50.dp)
                                .clickable {
                                    viewModel.popOverlay()
                                    viewModel.jumpToHeadingLine(entry.bodyLineIndex)
                                }
                                .padding(start = (16 + (entry.level - 1) * 14).dp, end = 16.dp, top = 12.dp, bottom = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = entry.title,
                                style = MaterialTheme.typography.bodyLarge.copy(
                                    fontWeight = if (entry.level <= 2) FontWeight.SemiBold else FontWeight.Normal,
                                ),
                                color = ext.textHeading,
                                modifier = Modifier.weight(1f),
                            )
                            Text("H${entry.level}", style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AddSectionHeadingSheet(viewModel: TolariaViewModel) {
    var heading by remember { mutableStateOf("") }
    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Add section heading", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = heading,
                onValueChange = { heading = it },
                label = { Text("Section title") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = { viewModel.appendHeadingToCurrentNote(heading) },
                enabled = heading.isNotBlank(),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Add heading") }
        }
    }
}

/**
 * Custom Properties full manager (fields, tags, note width, add/edit/delete).
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CustomPropertiesSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val customProps = remember(note.properties) { note.properties.filterNot { SystemMetadata.isReservedKey(it.key) } }
    var newTag by remember { mutableStateOf("") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Custom properties",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.EditCustomProperty(note.id, null)) }) {
                    Text("+ Add")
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
            SectionHeadingLabel(text = "Fields")
            if (customProps.isEmpty()) {
                GroupedCardContainer {
                    PrototypeChoiceRow(
                        title = "Add your first property",
                        subtitle = "Track Owner, Priority, Date, URL, or custom values",
                        icon = PhosphorIcons.Plus,
                        iconTint = MaterialTheme.colorScheme.primary,
                        onClick = { viewModel.pushOverlay(ActiveOverlay.EditCustomProperty(note.id, null)) },
                    )
                }
            } else {
                GroupedCardContainer {
                    customProps.forEachIndexed { idx, prop ->
                        if (idx > 0) GroupedCardDivider(startIndent = 16.dp)
                        PrototypeChoiceRow(
                            title = prop.label,
                            value = prop.value.asDisplayText().ifBlank { "Empty" },
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.EditCustomProperty(note.id, prop.key)) },
                        )
                    }
                }
            }

            SectionHeadingLabel(text = "Tags")
            GroupedCardContainer {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (note.tags.isNotEmpty()) {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            note.tags.forEach { tag ->
                                Surface(
                                    onClick = {
                                        val next = note.tags.filterNot { it == tag }
                                        viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "tags", PropertyValue.ListVal(next)))
                                    },
                                    shape = RoundedCornerShape(16.dp),
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                ) {
                                    Text(
                                        text = "#$tag  ×",
                                        style = MaterialTheme.typography.labelLarge,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                    )
                                }
                            }
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = newTag,
                            onValueChange = { newTag = it },
                            placeholder = { Text("Add tag…") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        Button(
                            onClick = {
                                val clean = newTag.trim().removePrefix("#")
                                if (clean.isNotEmpty()) {
                                    val next = (note.tags + clean).distinct()
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "tags", PropertyValue.ListVal(next)))
                                    newTag = ""
                                }
                            },
                        ) { Text("Add") }
                    }
                }
            }

            SectionHeadingLabel(text = "Page layout")
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Note width",
                    value = when (note.noteWidth) {
                        NoteWidth.WIDE -> "Wide"
                        NoteWidth.NORMAL -> "Normal"
                        null -> "Default"
                    },
                    onClick = {
                        when (note.noteWidth) {
                            null -> viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "_width", PropertyValue.Text("wide")))
                            NoteWidth.WIDE -> viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "_width", PropertyValue.Text("normal")))
                            NoteWidth.NORMAL -> viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteProperty(note.id, "_width"))
                        }
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EditCustomPropertySheet(
    noteId: String,
    propKey: String?,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val existing = propKey?.let { k -> note.properties.firstOrNull { it.key == k } }

    var name by remember(existing) { mutableStateOf(existing?.key ?: "") }
    var kind by remember(existing) {
        mutableStateOf(
            when (existing?.value) {
                is PropertyValue.BoolVal -> "boolean"
                is PropertyValue.NumberVal -> "number"
                is PropertyValue.ListVal -> "list"
                else -> "text"
            },
        )
    }
    var valueText by remember(existing) { mutableStateOf(existing?.value?.asFormText() ?: "") }
    var boolVal by remember(existing) { mutableStateOf((existing?.value as? PropertyValue.BoolVal)?.value ?: true) }
    val suggestions = listOf("Owner", "Priority", "Due", "Link", "Location", "Source")

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(
            title = if (existing == null) "Add property" else "Edit ${existing.label}",
            onBack = { viewModel.popOverlay() },
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (existing == null) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Property name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    suggestions.forEach { s ->
                        Surface(
                            onClick = { name = s },
                            shape = RoundedCornerShape(10.dp),
                            color = ext.tile,
                            border = BorderStroke(1.dp, ext.line),
                        ) {
                            Text(s, style = MaterialTheme.typography.labelMedium, color = ext.textSecondary, modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp))
                        }
                    }
                }
            }
            PrototypeSegmentRow(
                options = listOf("text" to "Text", "number" to "Number", "boolean" to "Toggle", "list" to "List"),
                selected = kind,
                onSelect = { kind = it },
            )
            if (kind == "boolean") {
                GroupedCardContainer {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Enabled", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                        PrototypeToggleSwitch(checked = boolVal, onCheckedChange = { boolVal = it })
                    }
                }
            } else {
                OutlinedTextField(
                    value = valueText,
                    onValueChange = { valueText = it },
                    label = { Text(if (kind == "list") "Comma-separated values" else "Value") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Button(
                onClick = {
                    val cleanKey = name.trim()
                    if (cleanKey.isNotEmpty() && !SystemMetadata.isReservedKey(cleanKey)) {
                        val propVal = when (kind) {
                            "boolean" -> PropertyValue.BoolVal(boolVal)
                            "number" -> valueText.toDoubleOrNull()?.let { PropertyValue.NumberVal(it) } ?: PropertyValue.NumberVal(0.0)
                            "list" -> PropertyValue.ListVal(valueText.split(",").map { it.trim() }.filter { it.isNotEmpty() })
                            else -> PropertyValue.Text(valueText.trim())
                        }
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, cleanKey, propVal), "Saved $cleanKey")
                        viewModel.popOverlay()
                    }
                },
                enabled = name.isNotBlank(),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Save property") }

            if (existing != null) {
                TextButton(
                    onClick = {
                        viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteProperty(note.id, existing.key), "Removed ${existing.label}")
                        viewModel.popOverlay()
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Remove property", color = ext.errorText)
                }
            }
        }
    }
}

/**
 * Links & Backlinks sheet (`Neighborhood`) + AddLinkTarget + CreateLinkedNote.
 */
@Composable
fun NeighborhoodSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val note = snapshot.noteById(noteId) ?: state.selectedNote ?: return
    val neighborhood = remember(snapshot, note.id) { NeighborhoodBuilder.build(note, snapshot.notes) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(
            title = "Links & backlinks",
            onBack = { viewModel.popOverlay() },
            trailing = {
                TextButton(onClick = { viewModel.pushOverlay(ActiveOverlay.AddLinkTarget(note.id)) }) {
                    Text("+ Link")
                }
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
            if (neighborhood.groups.isEmpty()) {
                EmptyCollectionView(
                    icon = PhosphorIcons.ShareNetwork,
                    title = "No links yet",
                    subtitle = "Connect ${note.title} to projects, people, or reference notes.",
                    actionLabel = "Link a note",
                    onAction = { viewModel.pushOverlay(ActiveOverlay.AddLinkTarget(note.id)) },
                )
            } else {
                neighborhood.groups.forEach { group ->
                    SectionHeadingLabel(text = "${group.label} · ${group.notes.size}")
                    GroupedCardContainer {
                        group.notes.forEachIndexed { idx, linked ->
                            if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                            PrototypeChoiceRow(
                                title = linked.title,
                                subtitle = linked.type,
                                icon = TolariaIcons.forIconOrType(linked.icon, linked.type),
                                iconTint = ext.toneInk(linked.typeTone),
                                showChevron = true,
                                onClick = {
                                    viewModel.closeAllOverlays()
                                    viewModel.openNote(linked.id, fromWikilink = true)
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AddLinkTargetSheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val note = snapshot.noteById(noteId) ?: return
    var relKey by remember { mutableStateOf("related_to") }
    var query by remember { mutableStateOf("") }
    val candidates = remember(snapshot.notes, query, note.id) {
        snapshot.notes.filter {
            it.isMarkdown && it.id != note.id && (query.isBlank() || it.title.contains(query, ignoreCase = true))
        }.take(10)
    }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Add link", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            PrototypeSegmentRow(
                options = listOf("belongs_to" to "Belongs to", "related_to" to "Related to", "has" to "Has"),
                selected = relKey,
                onSelect = { relKey = it },
            )
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Search notes…") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            GroupedCardContainer {
                candidates.forEachIndexed { idx, target ->
                    if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                    PrototypeChoiceRow(
                        title = target.title,
                        subtitle = target.type,
                        icon = TolariaIcons.forIconOrType(target.icon, target.type),
                        iconTint = ext.toneInk(target.typeTone),
                        onClick = {
                            viewModel.applyWorkspaceEdit(
                                WorkspaceEdit.AddRelationship(note.id, relKey, target.title, "[[${target.title}]]"),
                                "Linked ${target.title}",
                            )
                            viewModel.popOverlay()
                        },
                    )
                }
            }
            OutlinedButton(
                onClick = { viewModel.pushOverlay(ActiveOverlay.CreateLinkedNote(note.id, query.trim())) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Create new linked note")
            }
        }
    }
}

@Composable
fun CreateLinkedNoteSheet(
    noteId: String,
    initialTitle: String,
    viewModel: TolariaViewModel,
) {
    var title by remember(initialTitle) { mutableStateOf(initialTitle) }
    var relKey by remember { mutableStateOf("related_to") }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Create linked note", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            OutlinedTextField(
                value = title,
                onValueChange = { title = it },
                label = { Text("New note title") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            PrototypeSegmentRow(
                options = listOf("belongs_to" to "Belongs to", "related_to" to "Related to"),
                selected = relKey,
                onSelect = { relKey = it },
            )
            Button(
                onClick = {
                    val clean = title.trim()
                    if (clean.isNotEmpty()) {
                        viewModel.applyWorkspaceEdit(
                            WorkspaceEdit.CreateRelationshipTarget(noteId, relKey, clean),
                            "Created & linked $clean",
                        )
                        viewModel.popOverlay()
                        viewModel.popOverlay()
                    }
                },
                enabled = title.isNotBlank(),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().height(48.dp),
            ) { Text("Create & link") }
        }
    }
}

/**
 * Real Git + session Version History & Line Diff Comparison (`note-tools.js`).
 */
@Composable
fun VersionHistorySheet(noteId: String, state: WorkspaceUiState, viewModel: TolariaViewModel) {
    val ext = LocalTolariaColors.current
    val revisions = state.noteRevisions[noteId].orEmpty()

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = "Version history", onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (revisions.isEmpty()) {
                EmptyCollectionView(
                    icon = PhosphorIcons.ClockCounterClockwise,
                    title = "No saved versions yet",
                    subtitle = "Edits and Git commits create snapshots you can inspect and restore anytime.",
                )
            } else {
                GroupedCardContainer {
                    revisions.forEachIndexed { idx, rev ->
                        if (idx > 0) GroupedCardDivider(startIndent = 50.dp)
                        PrototypeChoiceRow(
                            title = rev.summary.ifBlank { rev.stampLabel },
                            subtitle = "${rev.source} · ${rev.stampLabel}",
                            icon = if (rev.source.equals("git", true)) PhosphorIcons.GitCommit else PhosphorIcons.ClockCounterClockwise,
                            iconTint = if (idx == 0) MaterialTheme.colorScheme.primary else ext.textSecondary,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.CompareVersion(noteId, idx)) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun CompareVersionSheet(
    noteId: String,
    revisionIndex: Int,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
) {
    val ext = LocalTolariaColors.current
    val revisions = state.noteRevisions[noteId].orEmpty()
    val rev = revisions.getOrNull(revisionIndex) ?: return
    val currentText = state.editor.draftText.ifBlank { state.snapshot?.noteById(noteId)?.rawContent.orEmpty() }
    var tab by remember { mutableStateOf("diff") }

    val oldBody = remember(rev.content) { FrontmatterParser.parse(rev.content).body }
    val newBody = remember(currentText) { FrontmatterParser.parse(currentText).body }
    val diffLines = remember(oldBody, newBody) { MarkdownLineDiff.compare(oldBody, newBody) }

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = true) {
        PrototypeChromeBar(title = rev.summary.ifBlank { rev.stampLabel }, onBack = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f)
                .padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PrototypeSegmentRow(
                options = listOf("diff" to "Changes", "original" to "Original"),
                selected = tab,
                onSelect = { tab = it },
            )
            Column(
                modifier = Modifier
                    .weight(1f)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                GroupedCardContainer {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (tab == "diff") {
                            diffLines.forEach { line ->
                                val (bg, fg, prefix) = when (line.kind) {
                                    DiffLineKind.ADDED -> Triple(ext.diffAddBg, ext.diffAddFg, "+ ")
                                    DiffLineKind.REMOVED -> Triple(ext.diffRemoveBg, ext.diffRemoveFg, "− ")
                                    DiffLineKind.UNCHANGED -> Triple(Color.Transparent, ext.textSecondary, "  ")
                                }
                                Text(
                                    text = "$prefix${line.text}",
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 13.sp,
                                    ),
                                    color = fg,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(6.dp))
                                        .background(bg)
                                        .padding(horizontal = 8.dp, vertical = 3.dp),
                                )
                            }
                        } else {
                            Text(
                                text = oldBody,
                                style = MaterialTheme.typography.bodyMedium,
                                color = ext.textHeading,
                            )
                        }
                    }
                }
            }
            Button(
                onClick = { viewModel.restoreNoteRevision(noteId, rev.content) },
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp).height(50.dp),
            ) {
                Text("Restore this version")
            }
        }
    }
}

/**
 * Share & Copy sheet (Markdown preview + Include properties toggle + Share link / Android Share / Copy MD / Copy text / Export PDF).
 */
@Composable
fun ShareCopySheet(
    noteId: String,
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onShareNote: (Note) -> Unit,
    onExportPdf: (Note) -> Unit,
) {
    val ext = LocalTolariaColors.current
    val note = state.snapshot?.noteById(noteId) ?: state.selectedNote ?: return
    val clipboard = LocalClipboardManager.current
    var includeProperties by remember { mutableStateOf(true) }

    val raw = state.editor.draftText.takeIf { state.editor.noteId == note.id && it.isNotBlank() } ?: note.rawContent.orEmpty()
    val bodyOnly = remember(raw) { FrontmatterParser.parse(raw).body }
    val previewPayload = if (includeProperties) raw else bodyOnly

    PrototypeModalHost(onDismiss = { viewModel.popOverlay() }, fullHeight = false) {
        PrototypeChromeBar(title = "Share & copy", onClose = { viewModel.popOverlay() })
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            GroupedCardContainer {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = previewPayload.take(360).ifBlank { note.title },
                        style = MaterialTheme.typography.bodyMedium.copy(fontFamily = FontFamily.Monospace, fontSize = 12.5.sp),
                        color = ext.textSecondary,
                        maxLines = 6,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                GroupedCardDivider()
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Include properties", style = MaterialTheme.typography.bodyLarge, color = ext.textHeading, modifier = Modifier.weight(1f))
                    PrototypeToggleSwitch(checked = includeProperties, onCheckedChange = { includeProperties = it })
                }
            }

            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Share a link",
                    subtitle = "Create a temporary read-only web link",
                    icon = PhosphorIcons.GlobeSimple,
                    iconTint = MaterialTheme.colorScheme.primary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.PublishLink(note.id)) },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Share via Android",
                    icon = PhosphorIcons.ShareNetwork,
                    onClick = {
                        viewModel.popOverlay()
                        onShareNote(note)
                    },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Copy Markdown",
                    icon = PhosphorIcons.Copy,
                    onClick = {
                        clipboard.setText(AnnotatedString(previewPayload))
                        viewModel.showSnackbar("Copied Markdown")
                        viewModel.popOverlay()
                    },
                )
                GroupedCardDivider(startIndent = 50.dp)
                PrototypeChoiceRow(
                    title = "Copy plain text",
                    icon = PhosphorIcons.FileText,
                    onClick = {
                        val plain = bodyOnly.replace(Regex("""[#*_`~\[\]]"""), "")
                        clipboard.setText(AnnotatedString(plain))
                        viewModel.showSnackbar("Copied plain text")
                        viewModel.popOverlay()
                    },
                )
                if (note.isMarkdown) {
                    GroupedCardDivider(startIndent = 50.dp)
                    PrototypeChoiceRow(
                        title = "Export as PDF",
                        icon = PhosphorIcons.FileArrowDown,
                        onClick = {
                            viewModel.popOverlay()
                            onExportPdf(note)
                        },
                    )
                }
            }
        }
    }
}
