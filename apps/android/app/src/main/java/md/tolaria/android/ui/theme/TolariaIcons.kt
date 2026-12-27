package md.tolaria.android.ui.theme

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Article
import androidx.compose.material.icons.automirrored.outlined.Label
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Dashboard
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.EmojiObjects
import androidx.compose.material.icons.outlined.Event
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.RocketLaunch
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material.icons.outlined.WorkOutline
import androidx.compose.ui.graphics.vector.ImageVector

/**
 * Maps Phosphor/desktop icon identifiers and Type names to crisp Material 3 vector glyphs,
 * while preserving custom emoji note icons directly.
 */
object TolariaIcons {
    private val phosphorMap: Map<String, ImageVector> = mapOf(
        "note" to Icons.Outlined.Description,
        "file-text" to Icons.Outlined.Description,
        "rocket" to Icons.Outlined.RocketLaunch,
        "project" to Icons.Outlined.RocketLaunch,
        "user" to Icons.Outlined.Person,
        "person" to Icons.Outlined.Person,
        "calendar" to Icons.Outlined.CalendarToday,
        "event" to Icons.Outlined.Event,
        "meeting" to Icons.Outlined.CalendarToday,
        "book" to Icons.AutoMirrored.Outlined.MenuBook,
        "book-open" to Icons.AutoMirrored.Outlined.MenuBook,
        "feather" to Icons.Outlined.EditNote,
        "essay" to Icons.Outlined.EditNote,
        "lightbulb" to Icons.Outlined.EmojiObjects,
        "idea" to Icons.Outlined.EmojiObjects,
        "map-pin" to Icons.Outlined.LocationOn,
        "place" to Icons.Outlined.LocationOn,
        "tag" to Icons.Outlined.Tag,
        "topic" to Icons.AutoMirrored.Outlined.Label,
        "kanban" to Icons.Outlined.Dashboard,
        "layers" to Icons.Outlined.Layers,
        "folder" to Icons.Outlined.Folder,
        "target" to Icons.Outlined.Flag,
        "check-square" to Icons.Outlined.Checklist,
        "task" to Icons.Outlined.TaskAlt,
        "code" to Icons.Outlined.Code,
        "flask" to Icons.Outlined.Science,
        "briefcase" to Icons.Outlined.WorkOutline,
        "star" to Icons.Outlined.StarOutline,
        "bookmark" to Icons.Outlined.BookmarkBorder,
        "archive" to Icons.Outlined.Inventory2,
        "sparkles" to Icons.Outlined.AutoAwesome,
        "article" to Icons.AutoMirrored.Outlined.Article,
    )

    val availableIconNames: List<String> = listOf(
        "note", "rocket", "user", "calendar", "book", "feather", "lightbulb",
        "map-pin", "tag", "kanban", "target", "check-square", "code", "flask",
        "briefcase", "star", "bookmark", "folder", "sparkles", "article",
    )

    fun isEmojiIcon(value: String?): Boolean {
        val trimmed = value?.trim() ?: return false
        if (trimmed.isEmpty()) return false
        if (Regex("^[a-z][a-z0-9-]*$").matches(trimmed)) return false
        return trimmed.codePoints().anyMatch { cp ->
            cp >= 0x1F000 || (cp in 0x2600..0x27BF) || cp == 0x2B50
        }
    }

    fun forIconOrType(iconName: String?, typeName: String? = null): ImageVector {
        val normalizedIcon = iconName?.trim()?.lowercase()
        if (normalizedIcon != null && phosphorMap.containsKey(normalizedIcon)) {
            return phosphorMap.getValue(normalizedIcon)
        }
        val normalizedType = typeName?.trim()?.lowercase()
        return when (normalizedType) {
            "meeting", "event" -> Icons.Outlined.CalendarToday
            "place" -> Icons.Outlined.LocationOn
            "essay" -> Icons.Outlined.EditNote
            "idea" -> Icons.Outlined.EmojiObjects
            "book" -> Icons.AutoMirrored.Outlined.MenuBook
            "project" -> Icons.Outlined.RocketLaunch
            "person" -> Icons.Outlined.Person
            "topic" -> Icons.Outlined.Tag
            "area", "responsibility" -> Icons.Outlined.Layers
            "procedure" -> Icons.Outlined.Checklist
            "measure" -> Icons.Outlined.Flag
            else -> Icons.Outlined.Description
        }
    }
}
