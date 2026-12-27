package md.tolaria.android.ui.properties

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.PropertyValueKind
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.components.TypeGlyphBadge
import md.tolaria.android.ui.components.formatRowTimestamp
import md.tolaria.android.ui.components.tolariaFilterChipColors
import md.tolaria.android.ui.theme.LocalTolariaColors

private val SUGGESTED_REL_KEYS = listOf("belongs_to" to "Belongs to", "related_to" to "Related to", "has" to "Has")
private val QUICK_ICONS = listOf("file-text", "calendar", "folder", "book-open", "user", "lightbulb", "rocket", "star", "📝", "🚀", "📚", "💡")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PropertiesBottomSheet(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onDismiss: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = false)
    val ext = LocalTolariaColors.current
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = ext.panel,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        PropertiesInspectorContent(
            state = state,
            viewModel = viewModel,
            onClose = onDismiss,
            modifier = Modifier.fillMaxWidth().padding(bottom = 24.dp),
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PropertiesInspectorContent(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val note = state.selectedNote ?: return
    val scroll = rememberScrollState()

    var showTypePicker by remember { mutableStateOf(false) }
    var showAddPropertyDialog by remember { mutableStateOf(false) }
    var showAddTagDialog by remember { mutableStateOf(false) }
    var relPickerKey by remember { mutableStateOf<Pair<String, String>?>(null) }
    var showIconPicker by remember { mutableStateOf(false) }

    val hasTypeDefinition = remember(note.type, snapshot.typeDefinitions) {
        snapshot.typeDefinitions.keys.any { it.equals(note.type, ignoreCase = true) }
    }
    val refGroups = remember(snapshot, note.id) {
        NeighborhoodBuilder.inspectorReferenceGroups(note, snapshot.notes)
    }
    val displayModes = remember(snapshot.vaultConfig) { snapshot.vaultConfig.resolvedDisplayModes() }

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(ext.panel)
            .padding(horizontal = 16.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                text = "Properties",
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                color = ext.textHeading,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            IconButton(onClick = onClose, modifier = Modifier.size(44.dp)) {
                Icon(Icons.Outlined.Close, contentDescription = "Close properties", tint = ext.textSecondary)
            }
        }

        Column(
            modifier = Modifier.weight(1f, fill = false).verticalScroll(scroll),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // Note Identity Summary Header Card
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = ext.tile,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    TypeGlyphBadge(
                        typeName = note.type,
                        tone = note.typeTone,
                        customIcon = note.icon,
                    )
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = note.title,
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = ext.textHeading,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = note.filename,
                            style = MaterialTheme.typography.labelMedium,
                            color = ext.textFaint,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    IconButton(
                        onClick = { viewModel.pushOverlay(ActiveOverlay.RenameNote(note.id)) },
                        modifier = Modifier.size(40.dp),
                    ) {
                        Icon(Icons.Outlined.Edit, contentDescription = "Rename file", tint = ext.textSecondary, modifier = Modifier.size(18.dp))
                    }
                }
            }

            if (!hasTypeDefinition && note.type.isNotBlank()) {
                Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.primaryContainer) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = "Type \"${note.type}\" is not defined yet.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(
                            onClick = {
                                viewModel.applyWorkspaceEdit(WorkspaceEdit.CreateTypeDefinition(note.type), "Created Type ${note.type}")
                            },
                        ) { Text("Create Type") }
                    }
                }
            }

            GroupedCardContainer {
                Box {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(ext.tile)
                            .clickable { showTypePicker = true }
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Type", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary, modifier = Modifier.width(88.dp))
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = ext.toneContainer(note.typeTone),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = note.type,
                                    style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                    color = ext.toneInk(note.typeTone),
                                )
                                Icon(
                                    Icons.Outlined.KeyboardArrowDown,
                                    contentDescription = null,
                                    tint = ext.toneInk(note.typeTone),
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                        }
                    }
                    DropdownMenu(expanded = showTypePicker, onDismissRequest = { showTypePicker = false }) {
                        val types = (snapshot.typeDefinitions.keys + listOf("Note", "Meeting", "Project", "Person", "Book", "Essay")).distinct().sorted()
                        types.forEach { t ->
                            DropdownMenuItem(
                                text = { Text(t) },
                                onClick = {
                                    showTypePicker = false
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.ChangeNoteType(note.id, t))
                                },
                            )
                        }
                    }
                }
                InspectorEditableStatusRow(
                    value = note.status,
                    onCommit = { next -> viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "status", PropertyValue.Text(next))) },
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(ext.tile)
                        .clickable { viewModel.pushOverlay(ActiveOverlay.MoveNote(note.id)) }
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("Folder", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary, modifier = Modifier.width(88.dp))
                    Icon(Icons.Outlined.Folder, contentDescription = null, tint = ext.textSecondary, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = note.folderPath.ifBlank { "Vault root" },
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                        color = ext.textHeading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }
                InspectorKeyValueRow(
                    label = "Icon",
                    value = note.icon?.ifBlank { "Default" } ?: "Default",
                    onClick = { showIconPicker = !showIconPicker },
                )
                if (showIconPicker) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth().background(ext.tile).padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        val chipColors = tolariaFilterChipColors()
                        QUICK_ICONS.forEach { ic ->
                            FilterChip(
                                selected = note.icon == ic,
                                onClick = {
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "_icon", PropertyValue.Text(ic)))
                                    showIconPicker = false
                                },
                                colors = chipColors,
                                label = { Text(ic) },
                            )
                        }
                        FilterChip(
                            selected = note.icon == null,
                            onClick = {
                                viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteProperty(note.id, "_icon"))
                                showIconPicker = false
                            },
                            colors = chipColors,
                            label = { Text("Reset") },
                        )
                    }
                }
                InspectorKeyValueRow(
                    label = "Width",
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
                InspectorKeyValueRow(label = "Modified", value = formatRowTimestamp(note.modifiedAt).ifBlank { "—" })
            }

            SectionHeadingLabel(text = "Tags")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                note.tags.forEach { tag ->
                    val tagTone = NoteLibraryEngine.tagTone(tag)
                    Surface(shape = RoundedCornerShape(16.dp), color = ext.toneContainer(tagTone)) {
                        Row(
                            modifier = Modifier.padding(start = 12.dp, end = 6.dp, top = 5.dp, bottom = 5.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("#$tag", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium), color = ext.toneInk(tagTone))
                            IconButton(
                                onClick = {
                                    val nextTags = note.tags.filterNot { it == tag }
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "tags", PropertyValue.ListVal(nextTags)))
                                },
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.Outlined.Close, contentDescription = "Remove tag $tag", tint = ext.toneInk(tagTone), modifier = Modifier.size(14.dp))
                            }
                        }
                    }
                }
                OutlinedButton(onClick = { showAddTagDialog = true }) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Add tag")
                }
            }

            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                SectionHeadingLabel(text = "Custom properties", modifier = Modifier.weight(1f))
                TextButton(onClick = { showAddPropertyDialog = true }) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Text("Add")
                }
            }
            val customProps = note.properties.filterNot { SystemMetadata.isReservedKey(it.key) }
            if (customProps.isEmpty()) {
                Text("No custom properties on this note.", style = MaterialTheme.typography.bodyMedium, color = ext.textFaint)
            } else {
                GroupedCardContainer {
                    customProps.forEach { prop ->
                        CustomPropertyRow(
                            propKey = prop.key,
                            propLabel = prop.label,
                            value = prop.value,
                            displayMode = displayModes[prop.key],
                            onUpdate = { nextVal -> viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, prop.key, nextVal)) },
                            onDelete = { viewModel.applyWorkspaceEdit(WorkspaceEdit.DeleteProperty(note.id, prop.key), "Removed ${prop.label}") },
                            onSetDisplayMode = { mode -> viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePropertyDisplayMode(prop.key, mode)) },
                        )
                    }
                }
            }

            SectionHeadingLabel(text = "Relationships")
            val populatedRels = note.relationships.filter { it.values.isNotEmpty() }
            val populatedKeysNorm = populatedRels.map { SystemMetadata.normalizeKey(it.key) }.toSet()
            val missingSuggestions = SUGGESTED_REL_KEYS.filter { (k, _) -> k !in populatedKeysNorm }

            GroupedCardContainer {
                populatedRels.forEach { rel ->
                    Column(
                        modifier = Modifier.fillMaxWidth().background(ext.tile).padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(rel.label, style = MaterialTheme.typography.labelLarge, color = ext.textSecondary, modifier = Modifier.weight(1f))
                            TextButton(onClick = { relPickerKey = rel.key to rel.label }) { Text("+ Link") }
                        }
                        rel.values.forEach { rv ->
                            val targetRef = rv.ref ?: "[[${rv.title}]]"
                            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = rv.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.primary,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                IconButton(
                                    onClick = {
                                        if (rv.id != null) viewModel.openNote(rv.id, fromWikilink = true) else viewModel.followWikilink(targetRef)
                                        onClose()
                                    },
                                    modifier = Modifier.size(48.dp),
                                ) {
                                    Icon(Icons.AutoMirrored.Outlined.OpenInNew, contentDescription = "Open ${rv.title}", modifier = Modifier.size(18.dp))
                                }
                                IconButton(
                                    onClick = { viewModel.applyWorkspaceEdit(WorkspaceEdit.RemoveRelationship(note.id, rel.key, targetRef), "Removed link") },
                                    modifier = Modifier.size(48.dp),
                                ) {
                                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove ${rv.title}", modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
                missingSuggestions.forEach { (key, label) ->
                    Row(
                        modifier = Modifier.fillMaxWidth().background(ext.tile).padding(horizontal = 14.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(label, style = MaterialTheme.typography.labelLarge, color = ext.textSecondary, modifier = Modifier.weight(1f))
                        TextButton(onClick = { relPickerKey = key to label }) { Text("+ Link") }
                    }
                }
            }

            refGroups.forEach { group ->
                SectionHeadingLabel(text = "${group.label} (${group.notes.size})")
                GroupedCardContainer {
                    group.notes.forEach { related ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(ext.tile)
                                .clickable {
                                    viewModel.openNote(related.id, fromWikilink = true)
                                    onClose()
                                }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(Icons.Outlined.Link, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                            Text(related.title, style = MaterialTheme.typography.bodyMedium, color = ext.textHeading, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(related.type, style = MaterialTheme.typography.labelMedium, color = ext.textFaint)
                        }
                    }
                }
            }

            Spacer(Modifier.height(24.dp))
        }
    }

    if (showAddTagDialog) {
        var tagInput by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddTagDialog = false },
            title = { Text("Add tag") },
            text = { OutlinedTextField(value = tagInput, onValueChange = { tagInput = it }, label = { Text("Tag name") }, singleLine = true) },
            confirmButton = {
                TextButton(
                    onClick = {
                        val clean = tagInput.trim().removePrefix("#")
                        if (clean.isNotEmpty()) {
                            val next = (note.tags + clean).distinct()
                            viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "tags", PropertyValue.ListVal(next)))
                        }
                        showAddTagDialog = false
                    },
                ) { Text("Add") }
            },
            dismissButton = { TextButton(onClick = { showAddTagDialog = false }) { Text("Cancel") } },
        )
    }

    if (showAddPropertyDialog) {
        AddCustomPropertyDialog(
            onDismiss = { showAddPropertyDialog = false },
            onAdd = { key, value, mode ->
                viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, key, value), "Added $key")
                if (mode != null) viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdatePropertyDisplayMode(key, mode), recordUndo = false)
                showAddPropertyDialog = false
            },
        )
    }

    relPickerKey?.let { (key, label) ->
        RelationshipTargetPickerDialog(
            relLabel = label,
            notes = snapshot.notes.filter { it.isMarkdown && it.id != note.id },
            onDismiss = { relPickerKey = null },
            onSelectExisting = { target ->
                viewModel.applyWorkspaceEdit(
                    WorkspaceEdit.AddRelationship(note.id, key, target.title, "[[${target.title}]]"),
                    "Linked ${target.title}",
                )
                relPickerKey = null
            },
            onCreateMissing = { newTitle ->
                viewModel.applyWorkspaceEdit(
                    WorkspaceEdit.CreateRelationshipTarget(note.id, key, newTitle),
                    "Created & linked $newTitle",
                )
                relPickerKey = null
            },
        )
    }
}

@Composable
private fun InspectorKeyValueRow(
    label: String,
    value: String,
    isPlaceholder: Boolean = false,
    onClick: (() -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(ext.tile)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary, modifier = Modifier.width(88.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium.copy(
                fontWeight = if (isPlaceholder) FontWeight.Normal else FontWeight.Medium,
            ),
            color = if (isPlaceholder) ext.textFaint else ext.textHeading,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        trailing?.invoke()
    }
}

@Composable
private fun InspectorEditableStatusRow(value: String, onCommit: (String) -> Unit) {
    val ext = LocalTolariaColors.current
    var editing by remember { mutableStateOf(false) }
    var input by remember(value) { mutableStateOf(value) }
    if (!editing) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(ext.tile)
                .clickable { editing = true }
                .padding(horizontal = 14.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("Status", style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary, modifier = Modifier.width(88.dp))
            if (value.isBlank()) {
                Text("Add status…", style = MaterialTheme.typography.bodyMedium, color = ext.textFaint)
            } else {
                val tone = NoteLibraryEngine.statusTone(value)
                Surface(shape = RoundedCornerShape(10.dp), color = ext.toneContainer(tone)) {
                    Text(
                        text = value,
                        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Medium),
                        color = ext.toneInk(tone),
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
        }
    } else {
        Row(
            modifier = Modifier.fillMaxWidth().background(ext.tile).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(value = input, onValueChange = { input = it }, label = { Text("Status") }, singleLine = true, modifier = Modifier.weight(1f))
            TextButton(onClick = { onCommit(input.trim()); editing = false }) { Text("Save") }
        }
    }
}

@Composable
private fun CustomPropertyRow(
    propKey: String,
    propLabel: String,
    value: PropertyValue,
    displayMode: PropertyDisplayMode?,
    onUpdate: (PropertyValue) -> Unit,
    onDelete: () -> Unit,
    onSetDisplayMode: (PropertyDisplayMode?) -> Unit,
) {
    val ext = LocalTolariaColors.current
    var menuOpen by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf(false) }
    var editText by remember(value) { mutableStateOf(value.asFormText()) }

    Column(modifier = Modifier.fillMaxWidth().background(ext.tile).padding(horizontal = 14.dp, vertical = 10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(propLabel, style = MaterialTheme.typography.labelLarge, color = ext.textSecondary, modifier = Modifier.weight(1f))
            if (value is PropertyValue.BoolVal) {
                Switch(checked = value.value, onCheckedChange = { onUpdate(PropertyValue.BoolVal(it)) })
            } else {
                Text(
                    text = value.asDisplayText().ifBlank { "Empty" },
                    style = MaterialTheme.typography.bodyMedium,
                    color = ext.textHeading,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable { editing = !editing }.padding(horizontal = 8.dp),
                )
            }
            Box {
                IconButton(onClick = { menuOpen = true }, modifier = Modifier.size(36.dp)) {
                    Icon(Icons.Outlined.Edit, contentDescription = "Property options for $propLabel", modifier = Modifier.size(16.dp))
                }
                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                    DropdownMenuItem(text = { Text("Edit value") }, onClick = { menuOpen = false; editing = true })
                    PropertyDisplayMode.entries.forEach { mode ->
                        DropdownMenuItem(
                            text = { Text("Display: ${mode.wireName}${if (displayMode == mode) " ✓" else ""}") },
                            onClick = { menuOpen = false; onSetDisplayMode(mode) },
                        )
                    }
                    DropdownMenuItem(
                        text = { Text("Delete property", color = MaterialTheme.colorScheme.error) },
                        onClick = { menuOpen = false; onDelete() },
                    )
                }
            }
        }
        if (editing) {
            Row(modifier = Modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = editText, onValueChange = { editText = it }, singleLine = true, modifier = Modifier.weight(1f))
                TextButton(
                    onClick = {
                        val updated = when (value) {
                            is PropertyValue.NumberVal -> editText.toDoubleOrNull()?.let { PropertyValue.NumberVal(it) } ?: PropertyValue.Text(editText)
                            is PropertyValue.ListVal -> PropertyValue.ListVal(editText.split(",").map { it.trim() }.filter { it.isNotEmpty() })
                            else -> PropertyValue.Text(editText.trim())
                        }
                        onUpdate(updated)
                        editing = false
                    },
                ) { Text("Save") }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AddCustomPropertyDialog(
    onDismiss: () -> Unit,
    onAdd: (String, PropertyValue, PropertyDisplayMode?) -> Unit,
) {
    var key by remember { mutableStateOf("") }
    var selectedKind by remember { mutableStateOf(PropertyValueKind.STRING) }
    var rawValue by remember { mutableStateOf("") }
    var boolVal by remember { mutableStateOf(true) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Add custom property") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(value = key, onValueChange = { key = it }, label = { Text("Property name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                val kindChipColors = tolariaFilterChipColors()
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    PropertyValueKind.entries.forEach { k ->
                        FilterChip(selected = selectedKind == k, onClick = { selectedKind = k }, colors = kindChipColors, label = { Text(k.label) })
                    }
                }
                if (selectedKind == PropertyValueKind.BOOLEAN) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Value")
                        Switch(checked = boolVal, onCheckedChange = { boolVal = it })
                    }
                } else {
                    OutlinedTextField(
                        value = rawValue,
                        onValueChange = { rawValue = it },
                        label = {
                            Text(
                                when (selectedKind) {
                                    PropertyValueKind.DATE -> "YYYY-MM-DD"
                                    PropertyValueKind.LIST -> "Comma-separated values"
                                    PropertyValueKind.COLOR -> "Hex or tone (e.g. blue)"
                                    PropertyValueKind.URL -> "https://…"
                                    else -> "Value"
                                },
                            )
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val cleanKey = key.trim()
                    if (cleanKey.isNotEmpty() && !SystemMetadata.isReservedKey(cleanKey)) {
                        val propVal = when (selectedKind) {
                            PropertyValueKind.BOOLEAN -> PropertyValue.BoolVal(boolVal)
                            PropertyValueKind.NUMBER -> rawValue.toDoubleOrNull()?.let { PropertyValue.NumberVal(it) } ?: PropertyValue.NumberVal(0.0)
                            PropertyValueKind.LIST -> PropertyValue.ListVal(rawValue.split(",").map { it.trim() }.filter { it.isNotEmpty() })
                            else -> PropertyValue.Text(rawValue.trim())
                        }
                        onAdd(cleanKey, propVal, selectedKind.toDisplayMode())
                    }
                },
            ) { Text("Add") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

@Composable
private fun RelationshipTargetPickerDialog(
    relLabel: String,
    notes: List<Note>,
    onDismiss: () -> Unit,
    onSelectExisting: (Note) -> Unit,
    onCreateMissing: (String) -> Unit,
) {
    var query by remember { mutableStateOf("") }
    val matches = remember(query, notes) {
        if (query.isBlank()) notes.take(8)
        else notes.filter { it.title.contains(query, ignoreCase = true) || it.relativePath.contains(query, ignoreCase = true) }.take(8)
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Link in \"$relLabel\"") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = query, onValueChange = { query = it }, label = { Text("Search or create note…") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                matches.forEach { n ->
                    TextButton(onClick = { onSelectExisting(n) }, modifier = Modifier.fillMaxWidth()) {
                        Text("${n.title} (${n.type})", modifier = Modifier.fillMaxWidth(), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                if (query.trim().isNotEmpty() && matches.none { it.title.equals(query.trim(), ignoreCase = true) }) {
                    OutlinedButton(onClick = { onCreateMissing(query.trim()) }, modifier = Modifier.fillMaxWidth()) {
                        Text("Create & link \"${query.trim()}\"")
                    }
                }
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text("Close") } },
    )
}
