package md.tolaria.android.ui.properties

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.state.WorkspaceUiState
import md.tolaria.android.ui.components.GroupedCardContainer
import md.tolaria.android.ui.components.GroupedCardDivider
import md.tolaria.android.ui.components.PrototypeChoiceRow
import md.tolaria.android.ui.components.SectionHeadingLabel
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.StatusIndicatorIcon
import md.tolaria.android.ui.theme.TolariaIcons

private val DEFAULT_STATUSES = listOf("Draft", "In progress", "Done")

/**
 * Phone draggable bottom dock matching `properties.png` (`.t-dock` in `design.css`):
 * Starts at 47.5% height so the note stays readable above it, expands smoothly to 87% via drag or icon button.
 */
@Composable
fun PropertiesBottomSheet(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onDismiss: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    var expanded by remember { mutableStateOf(false) }
    var dragAccumulated by remember { mutableFloatStateOf(0f) }

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val targetHeight = if (expanded) maxHeight * 0.87f else maxHeight * 0.485f
        val sheetHeight by animateDpAsState(
            targetValue = targetHeight,
            animationSpec = spring(dampingRatio = 0.84f, stiffness = 420f),
            label = "propertiesDockHeight",
        )

        Surface(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(sheetHeight)
                .shadow(20.dp, RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp)),
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            color = ext.paper,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .navigationBarsPadding(),
            ) {
                // Drag handle
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .draggable(
                            orientation = Orientation.Vertical,
                            state = rememberDraggableState { delta -> dragAccumulated += delta },
                            onDragStopped = {
                                when {
                                    dragAccumulated < -48f -> expanded = true
                                    dragAccumulated > 90f && !expanded -> onDismiss()
                                    dragAccumulated > 48f && expanded -> expanded = false
                                }
                                dragAccumulated = 0f
                            },
                        )
                        .padding(top = 10.dp, bottom = 2.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Box(
                        modifier = Modifier
                            .size(width = 38.dp, height = 4.dp)
                            .clip(CircleShape)
                            .background(ext.outline.copy(alpha = 0.6f)),
                    )
                }

                PropertiesInspectorContent(
                    state = state,
                    viewModel = viewModel,
                    onClose = onDismiss,
                    showExpandToggle = true,
                    isExpanded = expanded,
                    onToggleExpand = { expanded = !expanded },
                    modifier = Modifier.weight(1f).fillMaxWidth(),
                )
            }
        }
    }
}

/**
 * Pixel-perfect Properties inspector matching `properties.png`, `top-props.png`, and `dark.png`.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PropertiesInspectorContent(
    state: WorkspaceUiState,
    viewModel: TolariaViewModel,
    onClose: () -> Unit,
    showExpandToggle: Boolean = false,
    isExpanded: Boolean = false,
    onToggleExpand: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val snapshot = state.snapshot ?: return
    val note = state.selectedNote ?: return
    val scroll = rememberScrollState()

    var expandedRow by remember(note.id) { mutableStateOf<String?>(null) }

    val customProps = remember(note.properties) {
        note.properties.filterNot { SystemMetadata.isReservedKey(it.key) }
    }
    val customSummary = remember(customProps, note.tags) {
        buildList {
            customProps.forEach { prop ->
                val v = prop.value.asDisplayText()
                if (v.isNotBlank()) add("${prop.label} → $v")
            }
            if (note.tags.isNotEmpty()) {
                add("Tags → ${note.tags.joinToString(", ")}")
            }
        }.joinToString(" · ")
    }

    val belongsToRel = remember(note.relationships) {
        note.relationships.firstOrNull { SystemMetadata.normalizeKey(it.key) == "belongs_to" }
    }
    val belongsToValue = belongsToRel?.values?.firstOrNull()

    val backlinks = remember(snapshot, note.id) {
        NeighborhoodBuilder.inspectorReferenceGroups(note, snapshot.notes)
            .filter { it.label.contains("Backlink", ignoreCase = true) || it.label.contains("Referenced", ignoreCase = true) }
            .flatMap { it.notes }
            .distinctBy { it.id }
    }
    val outgoingNotes = remember(snapshot, note.outgoingLinks, note.relationships) {
        val byTitle = snapshot.notes.associateBy { it.title.lowercase() }
        val byId = snapshot.notes.associateBy { it.id }
        buildList {
            note.outgoingLinks.forEach { target ->
                byTitle[target.lowercase()]?.let { add(it) }
            }
            note.relationships.flatMap { it.values }.forEach { rv ->
                val found = rv.id?.let { byId[it] } ?: byTitle[rv.title.lowercase()]
                if (found != null) add(found)
            }
        }.filter { it.id != note.id }.distinctBy { it.id }
    }

    val availableTypes = remember(snapshot.typeDefinitions) {
        (snapshot.typeDefinitions.keys + listOf("Note", "Meeting", "Place", "Book", "Project", "Idea", "Essay"))
            .distinct()
            .sorted()
    }
    val availableFolders = remember(snapshot.folderPaths) {
        snapshot.folderPaths.distinct().sorted()
    }
    val availableStatuses = remember(note.status) {
        (DEFAULT_STATUSES + listOfNotNull(note.status.takeIf { it.isNotBlank() })).distinct()
    }

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(ext.paper),
    ) {
        // Header bar (`Properties` + optional expand/shrink + `×`)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .padding(start = 18.dp, end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Properties",
                style = MaterialTheme.typography.titleLarge,
                color = ext.textHeading,
                modifier = Modifier
                    .weight(1f)
                    .semantics { heading() },
            )
            if (showExpandToggle) {
                IconButton(onClick = onToggleExpand, modifier = Modifier.size(42.dp)) {
                    Icon(
                        imageVector = if (isExpanded) PhosphorIcons.Shrink else PhosphorIcons.ArrowsOutSimple,
                        contentDescription = if (isExpanded) "Shrink properties" else "Expand properties",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(19.dp),
                    )
                }
            }
            IconButton(onClick = onClose, modifier = Modifier.size(42.dp)) {
                Icon(
                    imageVector = PhosphorIcons.X,
                    contentDescription = "Close properties",
                    tint = ext.textSecondary,
                    modifier = Modifier.size(20.dp),
                )
            }
        }

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(scroll)
                .padding(start = 14.dp, end = 14.dp, top = 4.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Card 1: Type, Status, Folder with inline-expanding `.t-value` pill pickers
            GroupedCardContainer {
                // Type row
                ExpandablePropertyRow(
                    label = "Type",
                    value = note.type,
                    expanded = expandedRow == "type",
                    onToggle = { expandedRow = if (expandedRow == "type") null else "type" },
                    leadingIcon = {
                        Icon(
                            imageVector = TolariaIcons.forIconOrType(note.icon, note.type),
                            contentDescription = null,
                            tint = ext.toneInk(note.typeTone),
                            modifier = Modifier.size(20.dp),
                        )
                    },
                ) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        availableTypes.forEach { t ->
                            PropertyChoicePill(
                                label = t,
                                selected = note.type.equals(t, ignoreCase = true),
                                onClick = {
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.ChangeNoteType(note.id, t))
                                    expandedRow = null
                                },
                            )
                        }
                    }
                }

                GroupedCardDivider()

                // Status row
                ExpandablePropertyRow(
                    label = "Status",
                    value = note.status.ifBlank { "Draft" },
                    expanded = expandedRow == "status",
                    onToggle = { expandedRow = if (expandedRow == "status") null else "status" },
                    leadingIcon = {
                        StatusIndicatorIcon(status = note.status.ifBlank { "Draft" }, size = 20.dp)
                    },
                ) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        availableStatuses.forEach { s ->
                            val isSelected = note.status.equals(s, ignoreCase = true) ||
                                (note.status.isBlank() && s == "Draft")
                            PropertyChoicePill(
                                label = s,
                                selected = isSelected,
                                onClick = {
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(note.id, "status", PropertyValue.Text(s)))
                                    expandedRow = null
                                },
                            )
                        }
                    }
                }

                GroupedCardDivider()

                // Folder row
                ExpandablePropertyRow(
                    label = "Folder",
                    value = note.folderPath.ifBlank { "Inbox" },
                    expanded = expandedRow == "folder",
                    onToggle = { expandedRow = if (expandedRow == "folder") null else "folder" },
                    leadingIcon = {
                        Icon(
                            imageVector = PhosphorIcons.Folder,
                            contentDescription = null,
                            tint = ext.textSecondary,
                            modifier = Modifier.size(20.dp),
                        )
                    },
                ) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 14.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PropertyChoicePill(
                            label = "Inbox",
                            selected = note.folderPath.isBlank(),
                            onClick = {
                                viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveNoteToFolder(note.id, ""), "Moved to Inbox")
                                expandedRow = null
                            },
                        )
                        availableFolders.forEach { folder ->
                            PropertyChoicePill(
                                label = folder,
                                selected = note.folderPath == folder,
                                onClick = {
                                    viewModel.applyWorkspaceEdit(WorkspaceEdit.MoveNoteToFolder(note.id, folder), "Moved to $folder")
                                    expandedRow = null
                                },
                            )
                        }
                        Surface(
                            onClick = {
                                expandedRow = null
                                viewModel.pushOverlay(ActiveOverlay.FolderCreate(null, moveCurrentNoteAfter = true))
                            },
                            shape = RoundedCornerShape(10.dp),
                            color = ext.tile,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)),
                        ) {
                            Text(
                                text = "+ New folder",
                                style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.5.sp),
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                            )
                        }
                    }
                }
            }

            // Card 2: Custom properties summary card → ActiveOverlay.CustomProperties
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Custom properties",
                    subtitle = customSummary.ifBlank { "Add fields, tags, or note width" },
                    icon = PhosphorIcons.Tag,
                    iconTint = ext.textSecondary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.CustomProperties(note.id)) },
                )
            }

            // Card 3: Links & backlinks → ActiveOverlay.Neighborhood
            GroupedCardContainer {
                PrototypeChoiceRow(
                    title = "Links & backlinks",
                    icon = PhosphorIcons.ShareNetwork,
                    iconTint = ext.textSecondary,
                    showChevron = true,
                    onClick = { viewModel.pushOverlay(ActiveOverlay.Neighborhood(note.id)) },
                )
            }

            // Belongs to section
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                SectionHeadingLabel(
                    text = "Belongs to",
                    modifier = Modifier.padding(start = 6.dp, top = 4.dp, bottom = 0.dp),
                )
                GroupedCardContainer {
                    if (belongsToValue != null) {
                        val targetNote = belongsToValue.id?.let { snapshot.noteById(it) }
                            ?: snapshot.notes.firstOrNull { it.title.equals(belongsToValue.title, ignoreCase = true) }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .defaultMinSize(minHeight = 52.dp)
                                .clickable {
                                    if (targetNote != null) viewModel.openNote(targetNote.id, fromWikilink = true)
                                    else viewModel.followWikilink(belongsToValue.ref ?: "[[${belongsToValue.title}]]")
                                }
                                .padding(start = 16.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                imageVector = TolariaIcons.forIconOrType(targetNote?.icon, targetNote?.type ?: "Project"),
                                contentDescription = null,
                                tint = ext.toneInk(targetNote?.typeTone ?: md.tolaria.android.model.Tone.BLUE),
                                modifier = Modifier.size(19.dp),
                            )
                            Text(
                                text = belongsToValue.title,
                                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp, fontWeight = FontWeight.Medium),
                                color = ext.textHeading,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                imageVector = PhosphorIcons.CaretRight,
                                contentDescription = null,
                                tint = ext.textFaint,
                                modifier = Modifier.size(14.dp),
                            )
                            TextButton(
                                onClick = { viewModel.pushOverlay(ActiveOverlay.LinkNotePicker(forRelationKey = "belongs_to")) },
                            ) {
                                Text("Change", color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    } else {
                        PrototypeChoiceRow(
                            title = "Link a note",
                            icon = PhosphorIcons.LinkSimple,
                            iconTint = MaterialTheme.colorScheme.primary,
                            showChevron = true,
                            onClick = { viewModel.pushOverlay(ActiveOverlay.LinkNotePicker(forRelationKey = "belongs_to")) },
                        )
                    }
                }
            }

            // Backlinks · N
            if (backlinks.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SectionHeadingLabel(
                        text = "Backlinks · ${backlinks.size}",
                        modifier = Modifier.padding(start = 6.dp, top = 4.dp, bottom = 0.dp),
                    )
                    GroupedCardContainer {
                        backlinks.forEachIndexed { idx, linked ->
                            if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                            PrototypeChoiceRow(
                                title = linked.title,
                                icon = TolariaIcons.forIconOrType(linked.icon, linked.type),
                                iconTint = ext.toneInk(linked.typeTone),
                                showChevron = true,
                                onClick = { viewModel.openNote(linked.id, fromWikilink = true) },
                            )
                        }
                    }
                }
            }

            // Links in this note · N
            if (outgoingNotes.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    SectionHeadingLabel(
                        text = "Links in this note · ${outgoingNotes.size}",
                        modifier = Modifier.padding(start = 6.dp, top = 4.dp, bottom = 0.dp),
                    )
                    GroupedCardContainer {
                        outgoingNotes.forEachIndexed { idx, linked ->
                            if (idx > 0) GroupedCardDivider(startIndent = 48.dp)
                            PrototypeChoiceRow(
                                title = linked.title,
                                icon = TolariaIcons.forIconOrType(linked.icon, linked.type),
                                iconTint = ext.toneInk(linked.typeTone),
                                showChevron = true,
                                onClick = { viewModel.openNote(linked.id, fromWikilink = true) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ExpandablePropertyRow(
    label: String,
    value: String,
    expanded: Boolean,
    onToggle: () -> Unit,
    leadingIcon: @Composable () -> Unit,
    expandedContent: @Composable () -> Unit,
) {
    val ext = LocalTolariaColors.current
    val rotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = spring(dampingRatio = 0.8f, stiffness = 450f),
        label = "propChevronRotation",
    )

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .defaultMinSize(minHeight = 52.dp)
                .clickable(onClick = onToggle)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            leadingIcon()
            Text(
                text = label,
                style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.5.sp, fontWeight = FontWeight.Medium),
                color = ext.textHeading,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 15.sp),
                color = ext.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Icon(
                imageVector = PhosphorIcons.CaretDown,
                contentDescription = if (expanded) "Collapse $label" else "Expand $label",
                tint = ext.textFaint,
                modifier = Modifier.size(15.dp).rotate(rotation),
            )
        }
        AnimatedVisibility(
            visible = expanded,
            enter = expandVertically(spring(dampingRatio = 0.85f, stiffness = 440f)) + fadeIn(),
            exit = shrinkVertically(spring(dampingRatio = 0.9f, stiffness = 480f)) + fadeOut(),
        ) {
            expandedContent()
        }
    }
}

@Composable
private fun PropertyChoicePill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val ext = LocalTolariaColors.current
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(10.dp),
        color = if (selected) MaterialTheme.colorScheme.primaryContainer else ext.well,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (selected) {
                Icon(
                    imageVector = PhosphorIcons.Check,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.size(14.dp),
                )
            }
            Text(
                text = label,
                style = MaterialTheme.typography.labelLarge.copy(
                    fontSize = 13.5.sp,
                    fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                ),
                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
            )
        }
    }
}
