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
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import md.tolaria.android.core.library.NoteDisplayChip
import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.model.Note
import md.tolaria.android.model.Tone
import md.tolaria.android.model.VaultSyncRecord
import md.tolaria.android.model.VaultSyncState
import md.tolaria.android.ui.theme.InterTightFontFamily
import md.tolaria.android.ui.theme.LocalTolariaColors
import md.tolaria.android.ui.theme.MountainLakeArt
import md.tolaria.android.ui.theme.PhosphorIcons
import md.tolaria.android.ui.theme.TaskProgressRing
import md.tolaria.android.ui.theme.TolariaEmptyArtBlob
import md.tolaria.android.ui.theme.TolariaIcons
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Grouped white card matching `.t-group` in `design.css`:
 * 18dp corner radius, pure tile surface on paper canvas, 1dp internal line dividers.
 */
@Composable
fun GroupedCardContainer(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val ext = LocalTolariaColors.current
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(ext.tile),
        content = content,
    )
}

@Composable
fun GroupedCardDivider(
    modifier: Modifier = Modifier,
    startIndent: Dp = 0.dp,
) {
    val ext = LocalTolariaColors.current
    HorizontalDivider(
        modifier = modifier.padding(start = startIndent),
        thickness = 1.dp,
        color = ext.line,
    )
}

/**
 * Section label inside Settings, Properties, Sheets, and Overlays (`.t-label` in design.css).
 */
@Composable
fun SectionHeadingLabel(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = LocalTolariaColors.current.textSecondary,
) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelLarge.copy(
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = (-0.1).sp,
        ),
        color = color,
        modifier = modifier
            .semantics { heading() }
            .padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 6.dp),
    )
}

/**
 * Date section header in the note list (`Today`, `Yesterday`, `Earlier`, `Recent`) matching `.t-when`.
 */
@Composable
fun DateGroupHeading(
    text: String,
    isFirst: Boolean = false,
    isSplit: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(
                start = if (isSplit) 17.dp else 20.dp,
                end = 12.dp,
                top = if (isFirst) 10.dp else 17.dp,
                bottom = 2.dp,
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.headlineSmall,
            color = ext.textHeading,
            modifier = Modifier
                .weight(1f)
                .semantics { heading() },
        )
        trailing?.invoke()
    }
}

/**
 * Clean toggle switch matching `settings.png` & `proof-tasks.png`.
 */
@Composable
fun PrototypeToggleSwitch(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val ext = LocalTolariaColors.current
    val trackColor by animateColorAsState(
        targetValue = if (checked) MaterialTheme.colorScheme.primary else ext.well,
        label = "switchTrack",
    )
    val borderColor by animateColorAsState(
        targetValue = if (checked) MaterialTheme.colorScheme.primary else ext.outline,
        label = "switchBorder",
    )
    val thumbColor by animateColorAsState(
        targetValue = if (checked) MaterialTheme.colorScheme.onPrimary else ext.textSecondary,
        label = "switchThumb",
    )
    val thumbOffset by animateDpAsState(
        targetValue = if (checked) 22.dp else 4.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 520f),
        label = "switchThumbOffset",
    )
    val thumbSize by animateDpAsState(
        targetValue = if (checked) 24.dp else 18.dp,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = 520f),
        label = "switchThumbSize",
    )

    Box(
        modifier = modifier
            .size(width = 50.dp, height = 30.dp)
            .clip(CircleShape)
            .background(trackColor)
            .border(1.5.dp, borderColor, CircleShape)
            .clickable(enabled = enabled) { onCheckedChange(!checked) },
        contentAlignment = Alignment.CenterStart,
    ) {
        Box(
            modifier = Modifier
                .offset(x = thumbOffset)
                .size(thumbSize)
                .clip(CircleShape)
                .background(thumbColor),
        )
    }
}

/**
 * Prototype segmented pill selector matching `settings.png` Theme selector (`System` | `Light` | `Dark`).
 */
@Composable
fun <T> PrototypeSegmentRow(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEach { (value, label) ->
            val isSelected = value == selected
            val shape = if (isSelected) RoundedCornerShape(24.dp) else RoundedCornerShape(10.dp)
            val bg by animateColorAsState(
                targetValue = if (isSelected) MaterialTheme.colorScheme.primaryContainer else ext.well,
                label = "segBg",
            )
            val fg by animateColorAsState(
                targetValue = if (isSelected) MaterialTheme.colorScheme.onPrimaryContainer else ext.textHeading,
                label = "segFg",
            )
            Box(
                modifier = Modifier
                    .height(42.dp)
                    .clip(shape)
                    .background(bg)
                    .clickable { onSelect(value) }
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelLarge.copy(
                        fontSize = 14.sp,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                    ),
                    color = fg,
                    maxLines = 1,
                )
            }
        }
    }
}

/**
 * Responsive prototype sheet/dialog host:
 * - On compact phones (<600dp): bottom-anchored rounded-28dp sheet or full-screen paper panel.
 * - On tablet (>=600dp): centered floating rounded-27dp card (width min(498dp, 88%)) matching `design.css`.
 */
@Composable
fun PrototypeModalHost(
    onDismiss: () -> Unit,
    fullHeight: Boolean = false,
    showHandle: Boolean = true,
    maxDialogWidth: Dp = 498.dp,
    containerColor: Color = LocalTolariaColors.current.paper,
    content: @Composable ColumnScope.() -> Unit,
) {
    val ext = LocalTolariaColors.current
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = if (ext.dark) 0.56f else 0.36f))
            .clickable(
                interactionSource = remember { MutableInteractionSource() },
                indication = null,
                onClick = onDismiss,
            ),
    ) {
        val isTablet = maxWidth >= 600.dp
        if (isTablet) {
            Surface(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(horizontal = 24.dp, vertical = 32.dp)
                    .widthIn(max = maxDialogWidth)
                    .fillMaxWidth(0.88f)
                    .then(
                        if (fullHeight) Modifier.heightIn(max = 760.dp).fillMaxHeight(0.88f)
                        else Modifier.heightIn(max = 680.dp),
                    )
                    .imePadding()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                shape = RoundedCornerShape(27.dp),
                color = containerColor,
                shadowElevation = 16.dp,
            ) {
                Column(modifier = Modifier.fillMaxWidth(), content = content)
            }
        } else if (fullHeight) {
            Surface(
                modifier = Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                color = containerColor,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .navigationBarsPadding()
                        .imePadding(),
                    content = content,
                )
            }
        } else {
            Surface(
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .heightIn(max = maxHeight * 0.90f)
                    .imePadding()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = {},
                    ),
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
                color = containerColor,
                shadowElevation = 14.dp,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding(),
                ) {
                    if (showHandle) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 10.dp, bottom = 2.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(width = 36.dp, height = 4.dp)
                                    .clip(CircleShape)
                                    .background(ext.outline.copy(alpha = 0.55f)),
                            )
                        }
                    }
                    content()
                }
            }
        }
    }
}

/**
 * Standard prototype chrome header (`← Title` or `Title  ×`).
 */
@Composable
fun PrototypeChromeBar(
    title: String,
    onBack: (() -> Unit)? = null,
    onClose: (() -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .height(58.dp)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            IconButton(onClick = onBack, modifier = Modifier.size(48.dp)) {
                Icon(
                    imageVector = PhosphorIcons.ArrowLeft,
                    contentDescription = "Back",
                    tint = ext.textSecondary,
                    modifier = Modifier.size(22.dp),
                )
            }
        } else {
            Spacer(Modifier.width(12.dp))
        }
        Text(
            text = title,
            style = MaterialTheme.typography.titleLarge,
            color = ext.textHeading,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        trailing?.invoke()
        if (onClose != null) {
            IconButton(onClick = onClose, modifier = Modifier.size(48.dp)) {
                Icon(
                    imageVector = PhosphorIcons.X,
                    contentDescription = "Close",
                    tint = ext.textSecondary,
                    modifier = Modifier.size(22.dp),
                )
            }
        }
    }
}

/**
 * Standard row inside a `GroupedCardContainer` matching `.t-choice` in design.css.
 */
@Composable
fun PrototypeChoiceRow(
    title: String,
    subtitle: String? = null,
    value: String? = null,
    icon: ImageVector? = null,
    iconTint: Color = LocalTolariaColors.current.textSecondary,
    destructive: Boolean = false,
    showChevron: Boolean = false,
    selectedCheck: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val textColor = if (destructive) ext.errorText else ext.textHeading
    val resolvedIconTint = if (destructive) ext.errorText else iconTint

    Row(
        modifier = modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 52.dp)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (icon != null) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = resolvedIconTint,
                modifier = Modifier.size(21.dp),
            )
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.bodyLarge.copy(
                    fontSize = 15.5.sp,
                    fontWeight = FontWeight.Medium,
                ),
                color = textColor,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp),
                    color = ext.textSecondary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (!value.isNullOrBlank()) {
            Text(
                text = value,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 14.5.sp),
                color = ext.textSecondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        trailing?.invoke()
        if (selectedCheck) {
            Icon(
                imageVector = PhosphorIcons.Check,
                contentDescription = "Selected",
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(19.dp),
            )
        } else if (showChevron) {
            Icon(
                imageVector = PhosphorIcons.CaretRight,
                contentDescription = null,
                tint = ext.textFaint,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

/**
 * Tolaria-branded FilterChip colors using primaryContainer blue.
 */
@Composable
fun tolariaFilterChipColors() = FilterChipDefaults.filterChipColors(
    selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
    selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
    selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimaryContainer,
)

/**
 * Material 3 SingleChoiceSegmentedButtonRow with Tolaria Blue active pill styling.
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
 * Tactile spring press scale for buttons and interactive cards.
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
 * Rolling count pill badge matching `.t-headline > span` (minWidth 26dp, height 24dp).
 */
@Composable
fun AnimatedCountBadge(
    count: Int,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        modifier = modifier
            .height(24.dp)
            .defaultMinSize(minWidth = 26.dp),
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.padding(horizontal = 8.dp)) {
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
                    style = MaterialTheme.typography.labelLarge.copy(fontSize = 14.sp, fontWeight = FontWeight.SemiBold),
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
            markedSelected -> Icon(PhosphorIcons.Check, contentDescription = "Selected", tint = fgColor, modifier = Modifier.size(19.dp))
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
    size: Dp = 33.dp,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val initial = vaultName.trim().firstOrNull()?.uppercaseChar()?.toString() ?: "T"
    val (bg, fg, shape) = when (index % 3) {
        1 -> Triple(ext.toneContainer(Tone.PURPLE), ext.toneInk(Tone.PURPLE), RoundedCornerShape(10.dp))
        2 -> Triple(ext.toneContainer(Tone.ORANGE), ext.toneInk(Tone.ORANGE), RoundedCornerShape(14.dp, 14.dp, 5.dp, 14.dp))
        else -> Triple(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary, CircleShape)
    }
    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = initial,
            color = fg,
            style = MaterialTheme.typography.titleMedium.copy(fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold),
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

    // Matches prototype: clean synced cloud uses neutral `ext.textSecondary`, not bright green
    val (icon, tint, label) = when {
        !isGit -> Triple(PhosphorIcons.CloudCheck, ext.textSecondary, "Saved on device")
        isSyncing -> Triple(PhosphorIcons.ArrowsClockwise, MaterialTheme.colorScheme.primary, "Syncing")
        record.status == VaultSyncState.FAILED || record.status == VaultSyncState.DIVERGED ->
            Triple(PhosphorIcons.CloudSlash, ext.errorText, "Sync issue")
        pendingCount > 0 ->
            Triple(PhosphorIcons.CloudArrowUp, MaterialTheme.colorScheme.primary, "$pendingCount pending")
        else -> Triple(PhosphorIcons.CloudCheck, ext.textSecondary, "Up to date")
    }

    IconButton(
        onClick = onClick,
        modifier = modifier
            .size(44.dp)
            .semantics { contentDescription = "Sync status: $label" },
    ) {
        Box(
            modifier = Modifier.size(32.dp),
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
                        .defaultMinSize(minWidth = 16.dp)
                        .height(16.dp)
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary)
                        .border(1.5.dp, ext.well, CircleShape)
                        .padding(horizontal = 3.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = if (pendingCount > 9) "9+" else pendingCount.toString(),
                        color = MaterialTheme.colorScheme.onPrimary,
                        style = TextStyle(
                            fontSize = 9.5.sp,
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
 * Top Pill Search Bar matching `.a-appbar` in `top-phone.png`, `top-tab.png`, `top-port.png`, and `top-props.png`.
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
    isTabletMode: Boolean = false,
    elevated: Boolean = false,
    onOpenDrawer: () -> Unit,
    onStartSearch: () -> Unit,
    onSyncClick: () -> Unit,
    onVaultSwitcherClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val elevation by animateDpAsState(
        targetValue = if (elevated) 5.dp else 0.dp,
        animationSpec = spring(dampingRatio = 0.85f, stiffness = 420f),
        label = "searchBarElevation",
    )
    val barHeight = if (isTabletMode) 48.dp else 53.dp
    val hMargin = if (isTabletMode) 14.dp else 15.dp

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .padding(start = hMargin, end = hMargin, top = 6.dp, bottom = 4.dp)
            .height(barHeight),
        shape = RoundedCornerShape(32.dp),
        color = ext.well,
        shadowElevation = elevation,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = if (isTabletMode && !showMenuButton) 12.dp else 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (showMenuButton) {
                IconButton(onClick = onOpenDrawer, modifier = Modifier.size(44.dp)) {
                    Icon(
                        imageVector = PhosphorIcons.Menu,
                        contentDescription = "Open navigation",
                        tint = ext.textSecondary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
            Row(
                modifier = Modifier
                    .weight(1f)
                    .height(barHeight)
                    .clip(RoundedCornerShape(24.dp))
                    .combinedClickable(onClick = onStartSearch)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (isTabletMode) {
                    Icon(
                        imageVector = PhosphorIcons.MagnifyingGlass,
                        contentDescription = null,
                        tint = ext.textSecondary,
                        modifier = Modifier.size(18.dp),
                    )
                }
                Text(
                    text = "Search in $vaultName",
                    style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp),
                    color = ext.textSecondary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (!isTabletMode) {
                SyncStatusIconButton(
                    isGit = isGit,
                    isSyncing = isSyncing,
                    record = syncRecord,
                    onClick = onSyncClick,
                )
                IconButton(
                    onClick = onVaultSwitcherClick,
                    modifier = Modifier
                        .size(44.dp)
                        .semantics { contentDescription = "Switch vault. Current vault $vaultName" },
                ) {
                    VaultAvatarBadge(vaultName = vaultName, index = vaultIndex, size = 33.dp)
                }
            }
        }
    }
}

/**
 * Contextual Action Bar (CAB) shown during bulk multi-selection, including Edit fields & Trash.
 */
@Composable
fun ContextualBulkActionBar(
    selectedCount: Int,
    allFavorites: Boolean,
    allArchived: Boolean,
    showOrganize: Boolean,
    onClear: () -> Unit,
    onSelectAll: () -> Unit,
    onEditFields: () -> Unit = {},
    onToggleFavorite: () -> Unit,
    onOrganize: () -> Unit,
    onArchiveOrRestore: () -> Unit,
    onDelete: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier
            .fillMaxWidth()
            .height(60.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onClear, modifier = Modifier.size(44.dp)) {
                Icon(PhosphorIcons.X, contentDescription = "Clear selection", modifier = Modifier.size(20.dp))
            }
            Text(
                text = "$selectedCount",
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 4.dp),
            )
            IconButton(onClick = onSelectAll, modifier = Modifier.size(42.dp)) {
                Icon(PhosphorIcons.SelectAll, contentDescription = "Select all", modifier = Modifier.size(20.dp))
            }
            IconButton(onClick = onEditFields, modifier = Modifier.size(42.dp)) {
                Icon(PhosphorIcons.SlidersHorizontal, contentDescription = "Edit fields", modifier = Modifier.size(20.dp))
            }
            IconButton(onClick = onToggleFavorite, modifier = Modifier.size(42.dp)) {
                Icon(
                    if (allFavorites) PhosphorIcons.StarFilled else PhosphorIcons.Star,
                    contentDescription = if (allFavorites) "Unstar selected" else "Star selected",
                    modifier = Modifier.size(20.dp),
                )
            }
            if (showOrganize) {
                IconButton(onClick = onOrganize, modifier = Modifier.size(42.dp)) {
                    Icon(PhosphorIcons.CheckCircle, contentDescription = "Mark organized", modifier = Modifier.size(20.dp))
                }
            }
            IconButton(onClick = onArchiveOrRestore, modifier = Modifier.size(42.dp)) {
                Icon(
                    if (allArchived) PhosphorIcons.Tray else PhosphorIcons.Archive,
                    contentDescription = if (allArchived) "Restore selected" else "Archive selected",
                    modifier = Modifier.size(20.dp),
                )
            }
            IconButton(onClick = onDelete, modifier = Modifier.size(42.dp)) {
                Icon(PhosphorIcons.Trash, contentDescription = "Delete selected", modifier = Modifier.size(20.dp))
            }
        }
    }
}

/**
 * Pixel-perfect continuous note row matching `.t-entry` in `top-phone.png`, `top-tab.png`, `top-props.png`, `darkinbox.png`.
 * Bare 23dp semantic Phosphor glyph (no colored container), inset 1dp hairline divider, task progress ring,
 * gold star, tabular timestamp, 1-line snippet, optional chips, 49×45dp 10dp-radius thumbnail, and swipe-left tray.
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
    isSplitLayout: Boolean = false,
    showTopDivider: Boolean = false,
    onOpen: () -> Unit,
    onLongPress: () -> Unit,
    onSwipeStar: () -> Unit,
    onSwipePrimary: () -> Unit,
    onSwipeDelete: () -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val density = LocalDensity.current
    val haptics = LocalHapticFeedback.current
    var rowWidthPx by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var crossedFullThreshold by remember { mutableStateOf(false) }
    val trayWidthPx = with(density) { 152.dp.toPx() }

    val taskProgress = remember(note.rawContent) {
        TaskCheckboxEditor.progressFor(note.rawContent)
    }

    val rowBg by animateColorAsState(
        targetValue = when {
            isBulkSelected -> MaterialTheme.colorScheme.primaryContainer
            isActive -> MaterialTheme.colorScheme.primaryContainer
            else -> ext.tile
        },
        label = "noteRowBg",
    )

    val titleColor = if (isActive || isBulkSelected) {
        MaterialTheme.colorScheme.onPrimaryContainer
    } else {
        ext.textHeading
    }

    val primaryLabel = when {
        note.archived -> "Restore"
        isInboxScope -> "Organize"
        else -> "Archive"
    }
    val primaryIcon = when {
        note.archived -> PhosphorIcons.ArrowCounterClockwise
        isInboxScope -> PhosphorIcons.CheckCircle
        else -> PhosphorIcons.Archive
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(ext.tile)
            .onSizeChanged { rowWidthPx = it.width.toFloat().coerceAtLeast(1f) },
    ) {
        // Revealed swipe action tray (Star + Archive/Organize/Restore matching prototype `.t-swipes`)
        if (!isBulkMode && offsetX < -4f) {
            Row(
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .fillMaxHeight(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                SwipeTrayButton(
                    icon = if (note.favorite) PhosphorIcons.StarFilled else PhosphorIcons.Star,
                    label = if (note.favorite) "Unstar" else "Star",
                    bg = ext.accentA,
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
            }
        }

        // Foreground row
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(IntrinsicSize.Min)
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
                ),
        ) {
            // 3dp left accent edge on active tablet split row
            if (isActive && isSplitLayout) {
                Box(
                    modifier = Modifier
                        .align(Alignment.CenterStart)
                        .width(3.dp)
                        .fillMaxHeight()
                        .background(MaterialTheme.colorScheme.primary),
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .defaultMinSize(minHeight = if (isSplitLayout) 66.dp else 64.dp)
                    .padding(
                        horizontal = if (isSplitLayout) 15.dp else 20.dp,
                        vertical = if (isSplitLayout) 12.dp else 10.dp,
                    ),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(if (isSplitLayout) 9.dp else 12.dp),
            ) {
                // Bare 23dp semantic Phosphor glyph (or solid primary check circle when bulk selected)
                Box(
                    modifier = Modifier
                        .padding(top = 1.dp)
                        .size(23.dp)
                        .then(
                            if (isBulkSelected) Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.primary)
                            else Modifier,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    when {
                        isBulkSelected -> Icon(
                            imageVector = PhosphorIcons.Check,
                            contentDescription = "Selected",
                            tint = MaterialTheme.colorScheme.onPrimary,
                            modifier = Modifier.size(14.dp),
                        )
                        TolariaIcons.isEmojiIcon(note.icon) -> Text(note.icon.orEmpty(), fontSize = 16.sp)
                        else -> Icon(
                            imageVector = TolariaIcons.forIconOrType(note.icon, note.type),
                            contentDescription = note.type,
                            tint = ext.toneInk(note.typeTone),
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }

                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        val highlightBg = ext.markBg
                        val highlightFg = ext.textHeading
                        Text(
                            text = highlightSearchMatches(note.title, searchHighlight, highlightBg, highlightFg),
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontSize = if (isSplitLayout) 15.sp else 16.sp,
                                lineHeight = 22.sp,
                            ),
                            color = titleColor,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        if (isPendingSync) {
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.primary)
                                    .semantics { contentDescription = "Pending sync" },
                            )
                        }
                        val (doneTasks, totalTasks) = taskProgress
                        if (totalTasks > 0) {
                            TaskProgressRing(
                                completed = doneTasks,
                                total = totalTasks,
                                size = 12.dp,
                            )
                        }
                        if (note.favorite) {
                            Icon(
                                imageVector = PhosphorIcons.StarFilled,
                                contentDescription = "Favorite",
                                tint = ext.gold,
                                modifier = Modifier.size(13.dp),
                            )
                        }
                        Text(
                            text = formatRowTimestamp(note.modifiedAt),
                            style = MaterialTheme.typography.labelMedium,
                            color = ext.textFaint,
                            maxLines = 1,
                        )
                    }

                    Spacer(Modifier.height(3.dp))
                    val snippetText = note.snippet.ifBlank { note.type }
                    Text(
                        text = highlightSearchMatches(
                            snippetText,
                            searchHighlight,
                            ext.markBg,
                            ext.textHeading,
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = ext.textSecondary,
                        maxLines = previewLines.coerceIn(1, 3),
                        overflow = TextOverflow.Ellipsis,
                    )

                    if (chips.isNotEmpty()) {
                        Spacer(Modifier.height(6.dp))
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            chips.take(5).forEach { chip ->
                                NoteChipPill(chip = chip)
                            }
                        }
                    }
                }

                if (showThumbnail && !note.thumbnailPath.isNullOrBlank()) {
                    NoteThumbnailPreview(
                        thumbnailPath = note.thumbnailPath,
                        noteFolderPath = note.folderPath,
                        vaultRoot = vaultRoot,
                        modifier = Modifier
                            .size(width = 49.dp, height = 45.dp)
                            .align(Alignment.CenterVertically)
                            .clip(RoundedCornerShape(10.dp)),
                    )
                }
            }

            // Inset 1dp hairline divider matching `.t-rowwrap + .t-rowwrap:before`
            if (showTopDivider && !isActive) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .fillMaxWidth()
                        .padding(
                            start = if (isSplitLayout) 47.dp else 55.dp,
                            end = if (isSplitLayout) 15.dp else 18.dp,
                        )
                        .height(1.dp)
                        .background(ext.line),
                )
            }
        }
    }
}

@Composable
fun NoteThumbnailPreview(
    thumbnailPath: String?,
    noteFolderPath: String,
    vaultRoot: File?,
    modifier: Modifier = Modifier,
) {
    if (thumbnailPath.isNullOrBlank()) return
    when (thumbnailPath.trim().lowercase()) {
        "art:lake" -> MountainLakeArt(modifier = modifier)
        "art:poster" -> PosterTypographyArt(modifier = modifier)
        else -> {
            if (vaultRoot != null) {
                val imgFile = remember(vaultRoot, thumbnailPath, noteFolderPath) {
                    runCatching {
                        md.tolaria.android.core.storage.AttachmentManager.resolveLocalAttachment(
                            vaultRoot,
                            thumbnailPath,
                            noteFolderPath,
                        )
                    }.getOrNull()
                }
                if (imgFile != null) {
                    AsyncImage(
                        model = imgFile,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = modifier,
                    )
                }
            }
        }
    }
}

/**
 * Editorial "Aa" poster artwork matching `Letters in the city` thumbnail in `top-phone.png`.
 */
@Composable
fun PosterTypographyArt(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier.background(Color(0xFF1D418A)),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .align(Alignment.TopStart)
                .size(28.dp)
                .offset(x = (-6).dp, y = (-4).dp)
                .clip(CircleShape)
                .background(Color(0xFFE0482A)),
        )
        Box(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .size(26.dp)
                .offset(x = 6.dp, y = 6.dp)
                .clip(CircleShape)
                .background(Color(0xFFF0AD2A)),
        )
        Text(
            text = "Aa",
            fontFamily = InterTightFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = 20.sp,
            color = Color.White,
        )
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
            .width(76.dp)
            .fillMaxHeight()
            .background(bg)
            .combinedClickable(onClick = onClick)
            .padding(horizontal = 4.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(icon, contentDescription = label, tint = fg, modifier = Modifier.size(20.dp))
        Spacer(Modifier.height(2.dp))
        Text(label, color = fg, style = MaterialTheme.typography.labelMedium.copy(fontSize = 11.5.sp), maxLines = 1)
    }
}

@Composable
fun NoteChipPill(chip: NoteDisplayChip, modifier: Modifier = Modifier) {
    val ext = LocalTolariaColors.current
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(7.dp),
        color = ext.toneContainer(chip.tone),
    ) {
        Text(
            text = chip.label,
            style = MaterialTheme.typography.labelMedium.copy(fontSize = 12.sp, fontWeight = FontWeight.Medium),
            color = ext.toneInk(chip.tone),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
        )
    }
}

@Composable
fun EmptyCollectionView(
    icon: ImageVector = PhosphorIcons.Tray,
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
            .padding(horizontal = 28.dp, vertical = 48.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        TolariaEmptyArtBlob(icon = icon)
        Spacer(Modifier.height(4.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.headlineMedium.copy(fontSize = 24.sp),
            color = ext.textHeading,
            textAlign = TextAlign.Center,
        )
        if (!subtitle.isNullOrBlank()) {
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium.copy(fontSize = 15.sp, lineHeight = 22.sp),
                color = ext.textSecondary,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 320.dp),
            )
        }
        if (actionLabel != null && onAction != null) {
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = onAction,
                shape = RoundedCornerShape(24.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ),
            ) {
                Text(actionLabel, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold))
            }
        }
    }
}

fun formatRowTimestamp(timestampMs: Long?): String {
    if (timestampMs == null || timestampMs <= 0L) return ""
    val now = System.currentTimeMillis()
    val diff = (now - timestampMs).coerceAtLeast(0L)
    val oneDay = 86_400_000L
    return when {
        diff < oneDay -> SimpleDateFormat("h:mm a", Locale.US).format(Date(timestampMs))
        diff < 2 * oneDay -> SimpleDateFormat("h:mm a", Locale.US).format(Date(timestampMs))
        diff < 7 * oneDay -> SimpleDateFormat("EEE", Locale.US).format(Date(timestampMs))
        else -> SimpleDateFormat("MMM d", Locale.US).format(Date(timestampMs))
    }
}
