package md.tolaria.android.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Menu
import androidx.compose.material.icons.outlined.SelectAll
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material.icons.outlined.Unarchive
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import md.tolaria.android.core.library.NoteDisplayChip
import md.tolaria.android.model.Note
import md.tolaria.android.model.Tone
import md.tolaria.android.model.VaultSyncRecord
import md.tolaria.android.model.VaultSyncState
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.TolariaIcons
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Material 3 Expressive segmented grouped-card container matching the Android prototype (`a-set` / `t-group`).
 */
@Composable
fun GroupedCardContainer(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val ext = LocalTolariaColors.current
    val shape = RoundedCornerShape(24.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(ext.paper)
            .then(
                if (!ext.dark) Modifier.border(1.dp, ext.line.copy(alpha = 0.7f), shape) else Modifier,
            ),
        verticalArrangement = Arrangement.spacedBy(2.dp),
        content = content,
    )
}

@Composable
fun SectionHeadingLabel(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.primary,
) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
        color = color,
        modifier = modifier
            .semantics { heading() }
            .padding(start = 12.dp, end = 12.dp, top = 16.dp, bottom = 8.dp),
    )
}

/**
 * Tolaria-branded FilterChip colors using primaryContainer blue instead of muted gray.
 */
@Composable
fun tolariaFilterChipColors() = FilterChipDefaults.filterChipColors(
    selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
    selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
    selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
)

/**
 * Material 3 Expressive SingleChoiceSegmentedButtonRow with Tolaria Blue active pill styling.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun <T> TolariaSegmentedSelector(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    SingleChoiceSegmentedButtonRow(modifier = modifier.fillMaxWidth()) {
        options.forEachIndexed { idx, (value, label) ->
            SegmentedButton(
                selected = value == selected,
                onClick = { onSelect(value) },
                shape = SegmentedButtonDefaults.itemShape(index = idx, count = options.size),
                colors = SegmentedButtonDefaults.colors(
                    activeContainerColor = MaterialTheme.colorScheme.primaryContainer,
                    activeContentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    activeBorderColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.35f),
                    inactiveContainerColor = ext.tile,
                    inactiveContentColor = ext.textSecondary,
                    inactiveBorderColor = ext.line,
                ),
            ) {
                Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

/**
 * Tactile spring press scale for Material 3 Expressive buttons and cards.
 */
@Composable
fun Modifier.expressivePressScale(
    interactionSource: MutableInteractionSource,
    pressedScale: Float = 0.96f,
): Modifier {
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) pressedScale else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
        label = "pressScale",
    )
    return this.graphicsLayer {
        scaleX = scale
        scaleY = scale
    }
}

/**
 * Rolling mechanical count pill badge matching `.t-headline > span` with subtle vertical spring motion.
 */
@Composable
fun AnimatedCountBadge(
    count: Int,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(13.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        modifier = modifier
            .height(26.dp)
            .defaultMinSize(minWidth = 28.dp),
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 9.dp)) {
            AnimatedContent(
                targetState = count,
                transitionSpec = {
                    val dir = if (targetState > initialState) 1 else -1
                    (slideInVertically(spring(dampingRatio = 0.78f, stiffness = 500f)) { dir * it / 2 } + fadeIn())
                        .togetherWith(slideOutVertically(spring(dampingRatio = 0.9f, stiffness = 500f)) { -dir * it / 2 } + fadeOut())
                },
                label = "animatedCountBadge",
            ) { value ->
                Text(
                    text = value.toString(),
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
            }
        }
    }
}

fun highlightSearchMatches(
    text: String,
    query: String,
    highlightBg: Color,
    highlightFg: Color,
): AnnotatedString {
    val q = query.trim()
    if (q.isEmpty()) return AnnotatedString(text)
    return buildAnnotatedString {
        append(text)
        var start = text.indexOf(q, startIndex = 0, ignoreCase = true)
        while (start >= 0) {
            addStyle(
                SpanStyle(background = highlightBg, color = highlightFg, fontWeight = FontWeight.SemiBold),
                start,
                start + q.length,
            )
            start = text.indexOf(q, startIndex = start + q.length, ignoreCase = true)
        }
    }
}

@Composable
fun TypeGlyphBadge(
    typeName: String,
    tone: Tone,
    customIcon: String? = null,
    markedSelected: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val shape: Shape = when {
        markedSelected -> CircleShape
        typeName.equals("Meeting", true) || typeName.equals("Book", true) || typeName.equals("Project", true) ->
            RoundedCornerShape(13.dp)
        typeName.equals("Essay", true) ->
            RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp, bottomEnd = 10.dp, bottomStart = 20.dp)
        else -> CircleShape
    }
    val bgColor = if (markedSelected) MaterialTheme.colorScheme.primary else ext.toneContainer(tone)
    val fgColor = if (markedSelected) MaterialTheme.colorScheme.onPrimary else ext.toneInk(tone)

    Box(
        modifier = modifier
            .size(39.dp)
            .clip(shape)
            .background(bgColor),
        contentAlignment = Alignment.Center,
    ) {
        when {
            markedSelected -> Icon(Icons.Filled.Check, contentDescription = "Selected", tint = fgColor, modifier = Modifier.size(20.dp))
            TolariaIcons.isEmojiIcon(customIcon) -> Text(customIcon.orEmpty(), fontSize = 18.sp)
            else -> Icon(
                imageVector = TolariaIcons.forIconOrType(customIcon, typeName),
                contentDescription = typeName,
                tint = fgColor,
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

@Composable
fun VaultAvatarBadge(
    vaultName: String,
    index: Int = 0,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val initial = vaultName.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "T"
    val (bg, fg, shape) = when (index % 3) {
        1 -> Triple(ext.toneContainer(Tone.PURPLE), ext.toneInk(Tone.PURPLE), RoundedCornerShape(12.dp))
        2 -> Triple(ext.toneContainer(Tone.ORANGE), ext.toneInk(Tone.ORANGE), RoundedCornerShape(16.dp, 16.dp, 6.dp, 16.dp))
        else -> Triple(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary, CircleShape)
    }
    Box(
        modifier = modifier
            .size(36.dp)
            .clip(shape)
            .background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initial,
            color = fg,
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
        )
    }
}

@Composable
fun SyncStatusIconButton(
    isGit: Boolean,
    isSyncing: Boolean,
    record: VaultSyncRecord,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val pendingCount = if (isGit) record.pendingPaths.size else 0
    val rotation = if (isSyncing) {
        val transition = rememberInfiniteTransition(label = "syncSpin")
        val angle by transition.animateFloat(
            initialValue = 0f,
            targetValue = 360f,
            animationSpec = infiniteRepeatable(tween(950, easing = LinearEasing), RepeatMode.Restart),
            label = "syncAngle",
        )
        angle
    } else 0f

    val (icon, tint, label) = when {
        !isGit -> Triple(Icons.Outlined.Folder, ext.textSecondary, "Saved on device")
        isSyncing -> Triple(Icons.Outlined.Sync, MaterialTheme.colorScheme.primary, "Syncing")
        record.status == VaultSyncState.FAILED || record.status == VaultSyncState.DIVERGED ->
            Triple(Icons.Outlined.CloudOff, ext.errorText, "Sync issue")
        pendingCount > 0 ->
            Triple(Icons.Outlined.CloudUpload, MaterialTheme.colorScheme.primary, "$pendingCount pending")
        else -> Triple(Icons.Outlined.CloudDone, ext.successText, "Up to date")
    }

    IconButton(
        onClick = onClick,
        modifier = modifier
            .size(48.dp)
            .semantics { contentDescription = "Sync status: $label" },
    ) {
        Box(
            modifier = Modifier.size(34.dp),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier
                    .size(22.dp)
                    .then(if (isSyncing) Modifier.rotate(rotation) else Modifier),
            )
            if (isGit && !isSyncing && pendingCount > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .defaultMinSize(minWidth = 17.dp)
                        .height(17.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary)
                        .border(1.5.dp, ext.well, CircleShape)
                        .padding(horizontal = 4.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (pendingCount > 9) "9+" else pendingCount.toString(),
                        color = MaterialTheme.colorScheme.onPrimary,
                        style = TextStyle(
                            fontSize = 10.sp,
                            lineHeight = 10.sp,
                            fontWeight = FontWeight.Bold,
                            platformStyle = PlatformTextStyle(includeFontPadding = false),
                        ),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/**
 * M3 Expressive Docked Pill Search Bar matching `.a-appbar` in the Android prototype.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun DockedSearchAppBar(
    vaultName: String,
    vaultIndex: Int,
    isGit: Boolean,
    isSyncing: Boolean,
    syncRecord: VaultSyncRecord,
    showMenuButton: Boolean,
    elevated: Boolean = false,
    onOpenDrawer: () -> Unit,
    onStartSearch: () -> Unit,
    onSyncClick: () -> Unit,
    onVaultSwitcherClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val elevation by animateDpAsState(
        targetValue = if (elevated) 6.dp else 0.dp,
        animationSpec = spring(dampingRatio = 0.85f, stiffness = 420f),
        label = "searchBarElevation",
    )
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 6.dp)
            .height(56.dp),
        shape = RoundedCornerShape(32.dp),
        color = ext.well,
        shadowElevation = elevation,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showMenuButton) {
                IconButton(onClick = onOpenDrawer, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.Outlined.Menu, contentDescription = "Open navigation", tint = MaterialTheme.colorScheme.onSurface)
                }
            } else {
                Spacer(Modifier.width(12.dp))
            }
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(48.dp)
                    .clip(RoundedCornerShape(24.dp))
                    .combinedClickable(onClick = onStartSearch)
                    .padding(horizontal = 6.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                Text(
                    text = "Search in $vaultName",
                    style = MaterialTheme.typography.bodyLarge,
                    color = ext.textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            SyncStatusIconButton(
                isGit = isGit,
                isSyncing = isSyncing,
                record = syncRecord,
                onClick = onSyncClick,
            )
            IconButton(
                onClick = onVaultSwitcherClick,
                modifier = Modifier
                    .size(48.dp)
                    .semantics { contentDescription = "Switch vault. Current vault $vaultName" },
            ) {
                VaultAvatarBadge(vaultName = vaultName, index = vaultIndex)
            }
        }
    }
}

/**
 * Contextual Action Bar (CAB) shown during bulk multi-selection (L35).
 */
@Composable
fun ContextualBulkActionBar(
    selectedCount: Int,
    allFavorites: Boolean,
    allArchived: Boolean,
    showOrganize: Boolean,
    onClear: () -> Unit,
    onSelectAll: () -> Unit,
    onToggleFavorite: () -> Unit,
    onOrganize: () -> Unit,
    onArchiveOrRestore: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .height(64.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onClear, modifier = Modifier.size(48.dp)) {
                Icon(Icons.Outlined.Close, contentDescription = "Clear selection")
            }
            Text(
                text = "$selectedCount",
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 6.dp),
            )
            IconButton(onClick = onSelectAll, modifier = Modifier.size(48.dp)) {
                Icon(Icons.Outlined.SelectAll, contentDescription = "Select all")
            }
            IconButton(onClick = onToggleFavorite, modifier = Modifier.size(48.dp)) {
                Icon(
                    if (allFavorites) Icons.Filled.Star else Icons.Outlined.StarOutline,
                    contentDescription = if (allFavorites) "Unstar selected" else "Star selected",
                )
            }
            if (showOrganize) {
                IconButton(onClick = onOrganize, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.Outlined.CheckCircle, contentDescription = "Mark organized")
                }
            }
            IconButton(onClick = onArchiveOrRestore, modifier = Modifier.size(48.dp)) {
                Icon(
                    if (allArchived) Icons.Outlined.Unarchive else Icons.Outlined.Archive,
                    contentDescription = if (allArchived) "Restore selected" else "Archive selected",
                )
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(48.dp)) {
                Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete selected")
            }
        }
    }
}

/**
 * Swipeable Material 3 Expressive Note Row matching `.t-entry` in the Android prototype
 * with 68% full-swipe organize/archive, partial swipe actions (Star / Primary / explicit Delete),
 * long-press bulk selection, ordered property chips, pending dot, and optional thumbnail (L23, L24, L34, L35).
 */
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
fun NoteRowCard(
    note: Note,
    chips: List<NoteDisplayChip>,
    isActive: Boolean,
    isBulkSelected: Boolean,
    isBulkMode: Boolean,
    isPendingSync: Boolean,
    isInboxScope: Boolean,
    previewLines: Int,
    showThumbnail: Boolean,
    vaultRoot: File?,
    searchHighlight: String = "",
    onOpen: () -> Unit,
    onLongPress: () -> Unit,
    onSwipeStar: () -> Unit,
    onSwipePrimary: () -> Unit,
    onSwipeDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    var rowWidthPx by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var crossedFullThreshold by remember { mutableStateOf(false) }
    val trayWidthPx = with(density) { 216.dp.toPx() }

    val rowBg by animateColorAsState(
        targetValue = when {
            isBulkSelected -> MaterialTheme.colorScheme.primaryContainer
            isActive -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f)
            else -> ext.tile
        },
        label = "noteRowBg",
    )

    val primaryLabel = when {
        note.archived -> "Restore"
        isInboxScope -> "Organize"
        else -> "Archive"
    }
    val primaryIcon = when {
        note.archived -> Icons.Outlined.Unarchive
        isInboxScope -> Icons.Outlined.CheckCircle
        else -> Icons.Outlined.Archive
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(5.dp))
            .background(ext.well)
            .onSizeChanged { rowWidthPx = it.width.toFloat().coerceAtLeast(1f) },
    ) {
        // Revealed swipe action tray (hidden when bulk selecting)
        if (!isBulkMode && offsetX < -4f) {
            Row(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .fillMaxHeight(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwipeTrayButton(
                    icon = if (note.favorite) Icons.Filled.Star else Icons.Outlined.StarOutline,
                    label = if (note.favorite) "Unstar" else "Star",
                    bg = ext.toneContainer(Tone.ORANGE),
                    fg = ext.toneInk(Tone.ORANGE),
                    onClick = { offsetX = 0f; onSwipeStar() },
                )
                SwipeTrayButton(
                    icon = primaryIcon,
                    label = primaryLabel,
                    bg = MaterialTheme.colorScheme.primary,
                    fg = MaterialTheme.colorScheme.onPrimary,
                    onClick = { offsetX = 0f; onSwipePrimary() },
                )
                SwipeTrayButton(
                    icon = Icons.Outlined.DeleteOutline,
                    label = "Delete",
                    bg = MaterialTheme.colorScheme.error,
                    fg = MaterialTheme.colorScheme.onError,
                    onClick = { offsetX = 0f; onSwipeDelete() },
                )
            }
        }

        // Foreground tile
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .offset { IntOffset(offsetX.roundToInt(), 0) }
                .background(rowBg)
                .then(
                    if (!isBulkMode) {
                        Modifier.draggable(
                            orientation = Orientation.Horizontal,
                            state = rememberDraggableState { delta ->
                                offsetX = (offsetX + delta).coerceIn(-rowWidthPx * 0.85f, 0f)
                                val nowCrossed = (-offsetX / rowWidthPx) >= 0.68f
                                if (nowCrossed && !crossedFullThreshold) {
                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                }
                                crossedFullThreshold = nowCrossed
                            },
                            onDragStopped = {
                                val ratio = -offsetX / rowWidthPx
                                crossedFullThreshold = false
                                when {
                                    ratio >= 0.68f -> {
                                        offsetX = 0f
                                        onSwipePrimary()
                                    }
                                    -offsetX >= trayWidthPx * 0.35f -> offsetX = -trayWidthPx
                                    else -> offsetX = 0f
                                }
                            },
                        )
                    } else Modifier,
                )
                .combinedClickable(
                    onClick = {
                        if (offsetX < -10f) offsetX = 0f else onOpen()
                    },
                    onLongClick = {
                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                        onLongPress()
                    },
                )
                .padding(horizontal = 14.dp, vertical = 14.dp),
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            TypeGlyphBadge(
                typeName = note.type,
                tone = note.typeTone,
                customIcon = note.icon,
                markedSelected = isBulkSelected,
            )

            Column(modifier = Modifier.weight(1f)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val highlightBg = MaterialTheme.colorScheme.primaryContainer
                    val highlightFg = MaterialTheme.colorScheme.onPrimaryContainer
                    Text(
                        text = highlightSearchMatches(note.title, searchHighlight, highlightBg, highlightFg),
                        style = MaterialTheme.typography.titleMedium,
                        color = ext.textHeading,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (isPendingSync) {
                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary)
                                .semantics { contentDescription = "Pending sync" },
                        )
                    }
                    if (note.favorite) {
                        Icon(
                            imageVector = Icons.Filled.Star,
                            contentDescription = "Favorite",
                            tint = ext.gold,
                            modifier = Modifier.size(13.dp),
                        )
                    }
                    Text(
                        text = formatRowTimestamp(note.modifiedAt),
                        style = MaterialTheme.typography.labelMedium,
                        color = ext.textFaint,
                    )
                }

                Spacer(Modifier.height(3.dp))
                val snippetText = note.snippet.ifBlank { note.type }
                Text(
                    text = highlightSearchMatches(
                        snippetText,
                        searchHighlight,
                        MaterialTheme.colorScheme.primaryContainer,
                        MaterialTheme.colorScheme.onPrimaryContainer,
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                    color = ext.textSecondary,
                    maxLines = previewLines,
                    overflow = TextOverflow.Ellipsis,
                )

                if (chips.isNotEmpty()) {
                    Spacer(Modifier.height(7.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        chips.take(5).forEach { chip ->
                            NoteChipPill(chip = chip)
                        }
                    }
                }
            }

            if (showThumbnail && note.thumbnailPath != null && vaultRoot != null) {
                val imgFile = remember(vaultRoot, note.thumbnailPath) {
                    runCatching {
                        md.tolaria.android.core.storage.AttachmentManager.resolveLocalAttachment(
                            vaultRoot,
                            note.thumbnailPath,
                            note.folderPath,
                        )
                    }.getOrNull()
                }
                if (imgFile != null) {
                    AsyncImage(
                        model = imgFile,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(58.dp)
                            .align(Alignment.CenterVertically)
                            .clip(RoundedCornerShape(14.dp))
                            .border(1.dp, ext.line, RoundedCornerShape(14.dp)),
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun SwipeTrayButton(
    icon: ImageVector,
    label: String,
    bg: Color,
    fg: Color,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .width(72.dp)
            .fillMaxHeight()
            .background(bg)
            .combinedClickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = label, tint = fg, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(2.dp))
        Text(label, color = fg, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.sp), maxLines = 1)
    }
}

@Composable
fun NoteChipPill(chip: NoteDisplayChip, modifier: Modifier = Modifier) {
    val ext = LocalTolariaColors.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(8.dp),
        color = ext.toneContainer(chip.tone),
    ) {
        Text(
            text = chip.label,
            style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp),
            color = ext.toneInk(chip.tone),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        )
    }
}

@Composable
fun EmptyCollectionView(
    icon: ImageVector = Icons.Outlined.Inbox,
    title: String,
    subtitle: String? = null,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Column(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 24.dp, vertical = 56.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, contentDescription = null, tint = ext.textFaint, modifier = Modifier.size(40.dp))
        Text(title, style = MaterialTheme.typography.titleLarge, color = ext.textHeading)
        if (!subtitle.isNullOrBlank()) {
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, color = ext.textSecondary)
        }
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(4.dp))
            Button(
                onClick = onAction,
                shape = RoundedCornerShape(24.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ),
            ) {
                Text(actionLabel)
            }
        }
    }
}

fun formatRowTimestamp(timestampMs: Long?): String {
    if (timestampMs == null || timestampMs <= 0L) return ""
    val now = System.currentTimeMillis()
    val diff = (now - timestampMs).coerceAtLeast(0L)
    val oneMinute = 60_000L
    val oneHour = 3_600_000L
    val oneDay = 86_400_000L
    return when {
        diff < oneMinute -> "Just now"
        diff < oneHour -> "${diff / oneMinute}m ago"
        diff < oneDay -> "${diff / oneHour}h ago"
        diff < 2 * oneDay -> "Yesterday"
        diff < 7 * oneDay -> SimpleDateFormat("EEE", Locale.getDefault()).format(Date(timestampMs))
        else -> SimpleDateFormat("MMM d", Locale.getDefault()).format(Date(timestampMs))
    }
}
