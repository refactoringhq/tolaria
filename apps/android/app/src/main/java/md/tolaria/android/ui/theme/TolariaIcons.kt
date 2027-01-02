package md.tolaria.android.ui.theme

import androidx.compose.ui.graphics.vector.ImageVector

/**
 * Maps Phosphor/desktop icon identifiers and Type names directly to the exact
 * Phosphor 2.1.10 & Tolaria Android prototype vector glyphs, while preserving
 * custom emoji note icons directly.
 */
object TolariaIcons {
    private val phosphorMap: Map<String, () -> ImageVector> = mapOf(
        "note" to { PhosphorIcons.Note },
        "file-text" to { PhosphorIcons.FileText },
        "rocket" to { PhosphorIcons.RocketLaunch },
        "project" to { PhosphorIcons.ProjectCube },
        "user" to { PhosphorIcons.User },
        "person" to { PhosphorIcons.User },
        "calendar" to { PhosphorIcons.Calendar },
        "event" to { PhosphorIcons.Calendar },
        "meeting" to { PhosphorIcons.Calendar },
        "book" to { PhosphorIcons.BookOpen },
        "book-open" to { PhosphorIcons.BookOpen },
        "feather" to { PhosphorIcons.Feather },
        "essay" to { PhosphorIcons.Feather },
        "lightbulb" to { PhosphorIcons.Lightbulb },
        "light" to { PhosphorIcons.Lightbulb },
        "idea" to { PhosphorIcons.Lightbulb },
        "map-pin" to { PhosphorIcons.MapPin },
        "pin" to { PhosphorIcons.MapPin },
        "place" to { PhosphorIcons.MapPin },
        "tag" to { PhosphorIcons.Tag },
        "tags" to { PhosphorIcons.Tag },
        "topic" to { PhosphorIcons.Tag },
        "kanban" to { PhosphorIcons.Columns },
        "cards" to { PhosphorIcons.Cards },
        "layers" to { PhosphorIcons.Stack },
        "stack" to { PhosphorIcons.Stack },
        "folder" to { PhosphorIcons.Folder },
        "target" to { PhosphorIcons.Compass },
        "check-square" to { PhosphorIcons.ListChecks },
        "todo" to { PhosphorIcons.ListChecks },
        "task" to { PhosphorIcons.CheckCircle },
        "code" to { PhosphorIcons.Code },
        "cloud" to { PhosphorIcons.Cloud },
        "star" to { PhosphorIcons.Star },
        "bookmark" to { PhosphorIcons.Bookmark },
        "archive" to { PhosphorIcons.Archive },
        "sparkles" to { PhosphorIcons.Sparkle },
        "article" to { PhosphorIcons.regular("Article") },
        "package" to { PhosphorIcons.Package },
    )

    // Matches types.js `icons` 12-glyph grid (2 rows of 6)
    val prototypeTypeIcons: List<Pair<String, String>> = listOf(
        "note" to "Note",
        "calendar" to "Calendar",
        "pin" to "Place",
        "book" to "Book",
        "project" to "Project",
        "light" to "Idea",
        "feather" to "Feather",
        "todo" to "Checklist",
        "tags" to "Tag",
        "stack" to "Stack",
        "cloud" to "Cloud",
        "star" to "Star",
    )

    val availableIconNames: List<String> = prototypeTypeIcons.map { it.first }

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
            return phosphorMap.getValue(normalizedIcon)()
        }
        val normalizedType = typeName?.trim()?.lowercase()
        return when (normalizedType) {
            "meeting", "event" -> PhosphorIcons.Calendar
            "place" -> PhosphorIcons.MapPin
            "essay" -> PhosphorIcons.Feather
            "idea" -> PhosphorIcons.Lightbulb
            "book" -> PhosphorIcons.BookOpen
            "project" -> PhosphorIcons.ProjectCube
            "person" -> PhosphorIcons.User
            "topic" -> PhosphorIcons.Tag
            "area", "responsibility" -> PhosphorIcons.Stack
            "procedure" -> PhosphorIcons.ListChecks
            "measure" -> PhosphorIcons.Compass
            else -> PhosphorIcons.Note
        }
    }
}
