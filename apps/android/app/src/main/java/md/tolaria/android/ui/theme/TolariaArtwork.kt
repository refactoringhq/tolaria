package md.tolaria.android.ui.theme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import md.tolaria.android.model.Tone

/**
 * Things-inspired 12dp circular task progress pie-ring (`.task-ring` in design.css).
 */
@Composable
fun TaskProgressRing(
    completed: Int,
    total: Int,
    modifier: Modifier = Modifier,
    size: Dp = 12.dp,
) {
    if (total <= 0) return
    val tint = MaterialTheme.colorScheme.primary
    val progress = (completed.toFloat() / total.toFloat()).coerceIn(0f, 1f)
    Canvas(
        modifier = modifier
            .size(size)
            .semantics { contentDescription = "$completed of $total tasks completed" },
    ) {
        val strokeWidth = 1.3.dp.toPx()
        val radius = (this.size.minDimension - strokeWidth) / 2f
        val center = Offset(this.size.width / 2f, this.size.height / 2f)
        drawCircle(
            color = tint,
            radius = radius,
            center = center,
            style = Stroke(width = strokeWidth),
        )
        if (progress > 0f) {
            val inset = strokeWidth + 0.9.dp.toPx()
            val arcSize = Size(this.size.width - inset * 2f, this.size.height - inset * 2f)
            if (arcSize.width > 0f && arcSize.height > 0f) {
                drawArc(
                    color = tint,
                    startAngle = -90f,
                    sweepAngle = 360f * progress,
                    useCenter = true,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                )
            }
        }
    }
}

/**
 * Status circle icon matching `.t-status` in android.html:
 * - Draft: empty outlined ring (`--dim`)
 * - In progress: half-filled orange circle (`--orange-note`)
 * - Done: green checkmark (`--green-note`)
 */
@Composable
fun StatusIndicatorIcon(
    status: String,
    modifier: Modifier = Modifier,
    size: Dp = 20.dp,
) {
    val ext = LocalTolariaColors.current
    val normalized = status.trim().lowercase()
    when {
        normalized == "done" || normalized == "completed" -> {
            Icon(
                imageVector = PhosphorIcons.Check,
                contentDescription = null,
                tint = ext.toneInk(Tone.GREEN),
                modifier = modifier.size(size),
            )
        }
        normalized == "draft" || normalized == "planned" || normalized == "todo" || normalized.isEmpty() -> {
            val ringColor = ext.textFaint
            Canvas(modifier = modifier.size(size).padding(1.5.dp)) {
                val stroke = 1.75.dp.toPx()
                drawCircle(
                    color = ringColor,
                    radius = (this.size.minDimension - stroke) / 2f,
                    style = Stroke(width = stroke),
                )
            }
        }
        else -> {
            val ringColor = ext.toneInk(Tone.ORANGE)
            Canvas(modifier = modifier.size(size).padding(1.5.dp)) {
                val stroke = 1.75.dp.toPx()
                drawCircle(
                    color = ringColor,
                    radius = (this.size.minDimension - stroke) / 2f,
                    style = Stroke(width = stroke),
                )
                val inset = stroke + 1.5.dp.toPx()
                val arcSize = Size(this.size.width - inset * 2f, this.size.height - inset * 2f)
                if (arcSize.width > 0f) {
                    drawArc(
                        color = ringColor,
                        startAngle = -90f,
                        sweepAngle = 180f,
                        useCenter = true,
                        topLeft = Offset(inset, inset),
                        size = arcSize,
                    )
                }
            }
        }
    }
}

/**
 * Organic blob empty-state illustration matching `.empty-art` in design.css:
 * 108×89dp soft primaryContainer blob + 46dp primary icon + gold top-right sparkle + violet mid-left sparkle.
 */
@Composable
fun TolariaEmptyArtBlob(
    icon: ImageVector,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    val container = MaterialTheme.colorScheme.primaryContainer
    val tint = MaterialTheme.colorScheme.primary
    Box(
        modifier = modifier.size(width = 114.dp, height = 94.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(width = 108.dp, height = 89.dp)
                .clip(RoundedCornerShape(topStart = 48.dp, topEnd = 42.dp, bottomEnd = 46.dp, bottomStart = 44.dp))
                .background(container),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(44.dp),
            )
        }
        Icon(
            imageVector = PhosphorIcons.Sparkle,
            contentDescription = null,
            tint = ext.gold,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .offset(x = (-2).dp, y = 0.dp)
                .size(21.dp),
        )
        Icon(
            imageVector = PhosphorIcons.Sparkle,
            contentDescription = null,
            tint = ext.toneInk(Tone.PURPLE),
            modifier = Modifier
                .align(Alignment.TopStart)
                .offset(x = (-2).dp, y = 20.dp)
                .size(14.dp),
        )
    }
}

/**
 * Stylized Dolomites mountain lake artwork matching prototype `art("lake")` SVG.
 */
@Composable
fun MountainLakeArt(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        // Sky gradient
        drawRect(
            brush = Brush.verticalGradient(
                colors = listOf(Color(0xFFCDE6F7), Color(0xFFF6DFCA)),
                startY = 0f,
                endY = h * 0.62f,
            ),
            size = Size(w, h * 0.65f),
        )
        // Sun
        drawCircle(
            color = Color(0xFFFEF3C7),
            radius = h * 0.16f,
            center = Offset(w * 0.63f, h * 0.30f),
        )
        // Back ridge
        val backMountain = Path().apply {
            moveTo(0f, h * 0.56f)
            lineTo(w * 0.24f, h * 0.25f)
            lineTo(w * 0.45f, h * 0.47f)
            lineTo(w * 0.72f, h * 0.22f)
            lineTo(w, h * 0.52f)
            lineTo(w, h * 0.64f)
            lineTo(0f, h * 0.64f)
            close()
        }
        drawPath(backMountain, color = Color(0xFFD68D77))
        // Front pine ridge
        val frontRidge = Path().apply {
            moveTo(0f, h * 0.54f)
            lineTo(w * 0.18f, h * 0.42f)
            lineTo(w * 0.40f, h * 0.58f)
            lineTo(w * 0.78f, h * 0.46f)
            lineTo(w, h * 0.56f)
            lineTo(w, h * 0.66f)
            lineTo(0f, h * 0.66f)
            close()
        }
        drawPath(frontRidge, color = Color(0xFF285C62))
        // Lake water
        drawRect(
            brush = Brush.verticalGradient(
                colors = listOf(Color(0xFF47959E), Color(0xFF1A4B56)),
                startY = h * 0.62f,
                endY = h,
            ),
            topLeft = Offset(0f, h * 0.62f),
            size = Size(w, h * 0.38f),
        )
        // Sun reflection shimmer
        drawOval(
            color = Color(0x99FEF3C7),
            topLeft = Offset(w * 0.52f, h * 0.71f),
            size = Size(w * 0.20f, h * 0.06f),
        )
        // Foreground dark banks
        val leftBank = Path().apply {
            moveTo(0f, h * 0.78f)
            lineTo(w * 0.36f, h * 0.90f)
            lineTo(w * 0.45f, h)
            lineTo(0f, h)
            close()
        }
        drawPath(leftBank, color = Color(0xFF15383E))
        val rightBank = Path().apply {
            moveTo(w, h * 0.80f)
            lineTo(w * 0.66f, h * 0.92f)
            lineTo(w * 0.58f, h)
            lineTo(w, h)
            close()
        }
        drawPath(rightBank, color = Color(0xFF15383E))
    }
}

/**
 * Welcome screen fanned stationery artwork matching `welcome-home.png` and `.aa-art` in account.css.
 */
@Composable
fun WelcomeStationeryArt(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .width(280.dp)
            .height(192.dp),
        contentAlignment = Alignment.Center,
    ) {
        // Left mint checklist postcard (-16 deg)
        Box(
            modifier = Modifier
                .offset(x = (-58).dp, y = 14.dp)
                .rotate(-16f)
                .size(width = 122.dp, height = 148.dp)
                .shadow(6.dp, RoundedCornerShape(14.dp), ambientColor = Color(0x22112353))
                .clip(RoundedCornerShape(14.dp))
                .background(TolariaPalette.Green200)
                .padding(12.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(9.dp)) {
                Icon(
                    imageVector = PhosphorIcons.ListChecks,
                    contentDescription = null,
                    tint = TolariaPalette.Green700,
                    modifier = Modifier.size(26.dp),
                )
                Box(Modifier.fillMaxWidth(0.92f).height(5.dp).clip(CircleShape).background(TolariaPalette.Green700.copy(alpha = 0.40f)))
                Box(Modifier.fillMaxWidth(0.86f).height(5.dp).clip(CircleShape).background(TolariaPalette.Green700.copy(alpha = 0.40f)))
                Box(Modifier.fillMaxWidth(0.62f).height(5.dp).clip(CircleShape).background(TolariaPalette.Green700.copy(alpha = 0.40f)))
            }
        }

        // Right lavender essay postcard (+16 deg)
        Box(
            modifier = Modifier
                .offset(x = 58.dp, y = 14.dp)
                .rotate(16f)
                .size(width = 122.dp, height = 148.dp)
                .shadow(6.dp, RoundedCornerShape(14.dp), ambientColor = Color(0x22112353))
                .clip(RoundedCornerShape(14.dp))
                .background(TolariaPalette.Purple100)
                .padding(12.dp),
        ) {
            Column(
                horizontalAlignment = Alignment.End,
                verticalArrangement = Arrangement.spacedBy(9.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(
                    imageVector = PhosphorIcons.Feather,
                    contentDescription = null,
                    tint = TolariaPalette.Purple700,
                    modifier = Modifier.size(25.dp),
                )
                Box(Modifier.fillMaxWidth(0.92f).height(5.dp).clip(CircleShape).background(TolariaPalette.Purple700.copy(alpha = 0.40f)))
                Box(Modifier.fillMaxWidth(0.86f).height(5.dp).clip(CircleShape).background(TolariaPalette.Purple700.copy(alpha = 0.40f)))
                Box(Modifier.fillMaxWidth(0.62f).height(5.dp).clip(CircleShape).background(TolariaPalette.Purple700.copy(alpha = 0.40f)))
            }
        }

        // Center white mountain cover card (-3 deg)
        Box(
            modifier = Modifier
                .offset(y = (-2).dp)
                .rotate(-3f)
                .size(width = 128.dp, height = 154.dp)
                .shadow(10.dp, RoundedCornerShape(14.dp), ambientColor = Color(0x30112353))
                .clip(RoundedCornerShape(14.dp))
                .background(Color.White)
                .border(1.dp, Color(0x0F000000), RoundedCornerShape(14.dp))
                .padding(9.dp),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MountainLakeArt(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(1.23f)
                        .clip(RoundedCornerShape(10.dp)),
                )
                Spacer(Modifier.height(2.dp))
                Box(Modifier.fillMaxWidth(0.88f).height(5.dp).clip(CircleShape).background(Color(0xFF7B7B7B).copy(alpha = 0.36f)))
                Box(Modifier.fillMaxWidth(0.58f).height(5.dp).clip(CircleShape).background(Color(0xFF7B7B7B).copy(alpha = 0.36f)))
            }
        }

        // Circular white Tolaria Drop stamp (+9 deg)
        Surface(
            modifier = Modifier
                .offset(x = 40.dp, y = 58.dp)
                .rotate(9f)
                .size(56.dp),
            shape = CircleShape,
            color = Color.White,
            shadowElevation = 6.dp,
            border = androidx.compose.foundation.BorderStroke(2.dp, Color(0x14155DFF)),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = PhosphorIcons.TolariaDrop,
                    contentDescription = "Tolaria",
                    tint = Color.Unspecified,
                    modifier = Modifier.size(26.dp),
                )
            }
        }

        // Decorative sparkles
        Icon(
            imageVector = PhosphorIcons.Sparkle,
            contentDescription = null,
            tint = TolariaPalette.Yellow500,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .offset(x = (-14).dp, y = 4.dp)
                .size(28.dp),
        )
        Icon(
            imageVector = PhosphorIcons.Sparkle,
            contentDescription = null,
            tint = TolariaPalette.Blue500,
            modifier = Modifier
                .align(Alignment.TopStart)
                .offset(x = 24.dp, y = 18.dp)
                .size(20.dp),
        )
    }
}

/**
 * Vault startup & recovery fanned stack matching `.v-start-mark` in vaults.css.
 */
@Composable
fun VaultStartupMarkArt(
    failed: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val ext = LocalTolariaColors.current
    Box(
        modifier = modifier.size(width = 148.dp, height = 114.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .offset(x = (-24).dp, y = 5.dp)
                .rotate(-17f)
                .size(width = 76.dp, height = 90.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(TolariaPalette.Yellow300),
        )
        Box(
            modifier = Modifier
                .offset(x = 24.dp, y = 5.dp)
                .rotate(17f)
                .size(width = 76.dp, height = 90.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(TolariaPalette.Blue300),
        )
        Surface(
            modifier = Modifier.size(width = 80.dp, height = 94.dp),
            shape = RoundedCornerShape(17.dp),
            color = Color.White,
            shadowElevation = 6.dp,
            border = androidx.compose.foundation.BorderStroke(1.dp, Color(0x0E13213F)),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = PhosphorIcons.TolariaDrop,
                    contentDescription = "Tolaria",
                    tint = Color.Unspecified,
                    modifier = Modifier.size(34.dp),
                )
            }
        }
        if (failed) {
            Box(
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = (-10).dp, y = (-2).dp)
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(ext.accentA),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = PhosphorIcons.WarningCircle,
                    contentDescription = null,
                    tint = ext.toneInk(Tone.ORANGE),
                    modifier = Modifier.size(26.dp),
                )
            }
        } else {
            Icon(
                imageVector = PhosphorIcons.Sparkle,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = (-6).dp, y = 2.dp)
                    .size(22.dp),
            )
        }
    }
}

/**
 * Sunset rooftop terrace illustration for the Shared Guest Note (`publishing.js` `.pub-terrace`).
 */
@Composable
fun TerraceSunsetArt(modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        drawRect(color = Color(0xFFFFD3C0), size = size)
        drawCircle(color = Color(0xFFFEF6E2), radius = h * 0.26f, center = Offset(w * 0.66f, h * 0.46f))
        val farBuildings = Path().apply {
            moveTo(0f, h * 0.45f)
            lineTo(w * 0.14f, h * 0.40f)
            lineTo(w * 0.14f, h * 0.65f)
            lineTo(w * 0.30f, h * 0.44f)
            lineTo(w * 0.44f, h * 0.56f)
            lineTo(w * 0.60f, h * 0.42f)
            lineTo(w * 0.80f, h * 0.48f)
            lineTo(w, h * 0.28f)
            lineTo(w, h)
            lineTo(0f, h)
            close()
        }
        drawPath(farBuildings, color = Color(0xFFF09865))
        val nearRoofs = Path().apply {
            moveTo(0f, h * 0.74f)
            lineTo(w * 0.16f, h * 0.56f)
            lineTo(w * 0.32f, h * 0.68f)
            lineTo(w * 0.54f, h * 0.64f)
            lineTo(w * 0.74f, h * 0.54f)
            lineTo(w * 0.84f, h * 0.64f)
            lineTo(w, h * 0.72f)
            lineTo(w, h)
            lineTo(0f, h)
            close()
        }
        drawPath(nearRoofs, color = Color(0xFFA34946))
        // String lights wire
        val wire = Path().apply {
            moveTo(0f, h * 0.04f)
            quadraticTo(w * 0.25f, h * 0.40f, w * 0.50f, h * 0.10f)
            quadraticTo(w * 0.75f, h * 0.38f, w, h * 0.06f)
        }
        drawPath(wire, color = Color(0xFF513447), style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round))
        for (i in 1..11) {
            val t = i / 12f
            val bx = w * t
            val by = if (t < 0.5f) {
                val u = t * 2f
                (1 - u) * (1 - u) * (h * 0.08f) + 2 * (1 - u) * u * (h * 0.42f) + u * u * (h * 0.14f)
            } else {
                val u = (t - 0.5f) * 2f
                (1 - u) * (1 - u) * (h * 0.14f) + 2 * (1 - u) * u * (h * 0.40f) + u * u * (h * 0.10f)
            }
            drawCircle(color = Color(0xFFFFF5CE), radius = 3.2.dp.toPx(), center = Offset(bx, by))
        }
        // Railing
        drawRect(color = Color(0xFF402C4E), topLeft = Offset(0f, h * 0.78f), size = Size(w, h * 0.04f))
        drawRect(color = Color(0xFF402C4E), topLeft = Offset(0f, h * 0.93f), size = Size(w, h * 0.07f))
        var rx = 8.dp.toPx()
        while (rx < w) {
            drawRect(color = Color(0xFF402C4E), topLeft = Offset(rx, h * 0.80f), size = Size(2.5.dp.toPx(), h * 0.16f))
            rx += 18.dp.toPx()
        }
    }
}
