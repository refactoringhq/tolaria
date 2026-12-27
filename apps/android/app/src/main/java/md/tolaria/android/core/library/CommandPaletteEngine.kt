package md.tolaria.android.core.library

import md.tolaria.android.model.FileKind
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.WorkspaceSnapshot

enum class CommandGroup(val label: String) {
    NAVIGATION("Navigation"),
    NOTE("Note"),
    VIEW("View"),
    SETTINGS("Settings"),
}

data class PaletteCommand(
    val id: String,
    val label: String,
    val group: CommandGroup,
    val keywords: List<String> = emptyList(),
    val shortcutHint: String? = null,
    val enabled: Boolean = true,
)

data class CommandPaletteContext(
    val snapshot: WorkspaceSnapshot?,
    val selectedNote: Note?,
    val activeScope: CollectionScope,
    val canGoBack: Boolean,
    val canGoForward: Boolean,
    val canUndo: Boolean,
    val canRedo: Boolean,
    val isRawMode: Boolean,
    val defaultNoteWidth: NoteWidth,
    val hasGitRemote: Boolean,
    val canMoveSelectedViewUp: Boolean = false,
    val canMoveSelectedViewDown: Boolean = false,
)

enum class HardwareShortcutAction {
    COMMAND_PALETTE,
    QUICK_OPEN,
    FIND_IN_NOTE,
    NEW_NOTE,
    TOGGLE_RAW_EDITOR,
    TOGGLE_PROPERTIES,
    VIEW_EDITOR_ONLY,
    VIEW_EDITOR_LIST,
    VIEW_ALL_PANES,
    UNDO,
    REDO,
    SAVE_NOW,
    NEXT_NOTE,
    PREVIOUS_NOTE,
    ESCAPE,
}

/**
 * Context-aware Command Palette catalog, ranking, and Android hardware keyboard shortcut resolver
 * (L28, L29, L30, E07, V35).
 */
object CommandPaletteEngine {
    fun buildCommands(ctx: CommandPaletteContext): List<PaletteCommand> {
        val note = ctx.selectedNote
        val isMarkdown = note?.fileKind == FileKind.MARKDOWN
        val isTextLike = note != null && note.fileKind != FileKind.BINARY
        val activeFolder = (ctx.activeScope as? CollectionScope.FolderScope)?.folderPath
        val activeView = (ctx.activeScope as? CollectionScope.SavedViewScope)

        return buildList {
            // Navigation
            add(PaletteCommand("nav.quick_open", "Quick Open / Search notes", CommandGroup.NAVIGATION, listOf("search", "find", "vault", "open"), "Ctrl+P"))
            add(PaletteCommand("nav.inbox", "Go to Inbox", CommandGroup.NAVIGATION, listOf("inbox", "triage")))
            add(PaletteCommand("nav.all_notes", "Go to All Notes", CommandGroup.NAVIGATION, listOf("all", "notes")))
            add(PaletteCommand("nav.favorites", "Go to Favorites", CommandGroup.NAVIGATION, listOf("star", "favorites")))
            add(PaletteCommand("nav.archive", "Go to Archive", CommandGroup.NAVIGATION, listOf("archive")))
            add(PaletteCommand("nav.back", "Navigate Back", CommandGroup.NAVIGATION, listOf("back", "history"), enabled = ctx.canGoBack))
            add(PaletteCommand("nav.forward", "Navigate Forward", CommandGroup.NAVIGATION, listOf("forward", "history"), enabled = ctx.canGoForward))

            // Type navigation & typed creation
            ctx.snapshot?.typeDefinitions?.values?.filter { it.visible }?.forEach { typeDef ->
                add(PaletteCommand("nav.type:${typeDef.name}", "Go to ${NoteLibraryEngine.pluralizeTypeLabel(typeDef.name, typeDef.label)}", CommandGroup.NAVIGATION, listOf("type", typeDef.name.lowercase())))
                if (!typeDef.name.equals("Note", ignoreCase = true)) {
                    add(PaletteCommand("note.create_type:${typeDef.name}", "New ${typeDef.name}", CommandGroup.NOTE, listOf("new", "create", typeDef.name.lowercase())))
                }
            }

            // Note & Edit
            add(PaletteCommand("note.new", "New note", CommandGroup.NOTE, listOf("create", "add", "compose"), "Ctrl+N"))
            add(PaletteCommand("note.new_in_folder", "New note in current folder", CommandGroup.NOTE, listOf("folder", "create"), enabled = activeFolder != null))
            add(PaletteCommand("note.new_type", "New Type", CommandGroup.NOTE, listOf("create", "type", "schema")))
            add(PaletteCommand("note.new_view", "New Saved View", CommandGroup.NOTE, listOf("view", "filter", "create")))
            add(PaletteCommand("note.new_folder", "New Folder", CommandGroup.NOTE, listOf("folder", "create")))
            add(PaletteCommand("note.save", "Save note now", CommandGroup.NOTE, listOf("save", "flush"), "Ctrl+S", enabled = isTextLike))
            add(PaletteCommand("note.undo", "Undo workspace change", CommandGroup.NOTE, listOf("undo", "revert"), "Ctrl+Z", enabled = ctx.canUndo))
            add(PaletteCommand("note.redo", "Redo workspace change", CommandGroup.NOTE, listOf("redo", "repeat"), "Ctrl+Shift+Z", enabled = ctx.canRedo))
            add(PaletteCommand("note.find", "Find in note", CommandGroup.NOTE, listOf("find", "search"), "Ctrl+F", enabled = isTextLike))
            add(PaletteCommand("note.replace", "Replace in note", CommandGroup.NOTE, listOf("replace", "find"), enabled = isTextLike))
            add(PaletteCommand("note.paste_plain", "Paste as plain text", CommandGroup.NOTE, listOf("paste", "plain", "clipboard"), enabled = isTextLike))
            add(PaletteCommand("note.favorite", if (note?.favorite == true) "Remove from Favorites" else "Add to Favorites", CommandGroup.NOTE, listOf("star", "favorite"), enabled = isMarkdown))
            add(PaletteCommand("note.organize", if (note?.organized == true) "Move back to Inbox" else "Mark organized", CommandGroup.NOTE, listOf("inbox", "organize"), enabled = isMarkdown))
            add(PaletteCommand("note.archive", if (note?.archived == true) "Restore from Archive" else "Archive note", CommandGroup.NOTE, listOf("archive", "restore"), enabled = isMarkdown))
            add(PaletteCommand("note.neighborhood", "Open Neighborhood", CommandGroup.NOTE, listOf("graph", "links", "related"), enabled = isMarkdown))
            add(PaletteCommand("note.rename", "Rename file", CommandGroup.NOTE, listOf("rename", "filename"), enabled = note != null))
            add(PaletteCommand("note.rename_to_title", "Rename file to title", CommandGroup.NOTE, listOf("rename", "title"), enabled = isMarkdown))
            add(PaletteCommand("note.move_folder", "Move note to folder", CommandGroup.NOTE, listOf("move", "folder"), enabled = note != null))
            add(PaletteCommand("note.copy_link", "Copy Tolaria deep link", CommandGroup.NOTE, listOf("copy", "link", "url", "share"), enabled = note != null))
            add(PaletteCommand("note.copy_path", "Copy file path", CommandGroup.NOTE, listOf("copy", "path"), enabled = note != null))
            add(PaletteCommand("note.export_pdf", "Export note as PDF", CommandGroup.NOTE, listOf("pdf", "export", "print", "share"), enabled = isMarkdown))
            add(PaletteCommand("note.share", "Share / Open externally", CommandGroup.NOTE, listOf("share", "open", "external"), enabled = note != null))
            add(PaletteCommand("note.delete", "Delete note", CommandGroup.NOTE, listOf("delete", "remove", "trash"), enabled = note != null))

            // View & Layout
            add(PaletteCommand("view.toggle_raw", if (ctx.isRawMode) "Switch to Rich Editor" else "Switch to Raw Markdown", CommandGroup.VIEW, listOf("raw", "source", "markdown"), "Ctrl+\\", enabled = isMarkdown))
            add(PaletteCommand("view.toggle_properties", "Toggle Properties Inspector", CommandGroup.VIEW, listOf("properties", "inspector", "frontmatter"), "Ctrl+Shift+I", enabled = note != null))
            add(PaletteCommand("view.outline", "Open Table of Contents / Outline", CommandGroup.VIEW, listOf("toc", "outline", "headings"), enabled = isMarkdown))
            add(PaletteCommand("view.backlinks", "Show Backlinks", CommandGroup.VIEW, listOf("backlinks", "references"), enabled = note != null))
            add(PaletteCommand("view.editor_only", "Focus Editor Only", CommandGroup.VIEW, listOf("layout", "focus"), "Ctrl+1"))
            add(PaletteCommand("view.editor_list", "Show List and Editor", CommandGroup.VIEW, listOf("layout", "list"), "Ctrl+2"))
            add(PaletteCommand("view.all_panes", "Show All Panels", CommandGroup.VIEW, listOf("layout", "sidebar", "all"), "Ctrl+3"))
            add(PaletteCommand("view.customize_list", "Customize List Fields & Files", CommandGroup.VIEW, listOf("columns", "chips", "list", "files")))
            add(PaletteCommand("view.width_normal", "Set Default Note Width: Normal", CommandGroup.VIEW, listOf("width", "normal"), enabled = ctx.defaultNoteWidth != NoteWidth.NORMAL))
            add(PaletteCommand("view.width_wide", "Set Default Note Width: Wide", CommandGroup.VIEW, listOf("width", "wide"), enabled = ctx.defaultNoteWidth != NoteWidth.WIDE))
            if (activeView != null) {
                add(PaletteCommand("view.move_up", "Move ${activeView.label} up", CommandGroup.VIEW, listOf("view", "order", "up"), enabled = ctx.canMoveSelectedViewUp))
                add(PaletteCommand("view.move_down", "Move ${activeView.label} down", CommandGroup.VIEW, listOf("view", "order", "down"), enabled = ctx.canMoveSelectedViewDown))
            }

            // Vault & Settings
            add(PaletteCommand("settings.switch_vault", "Switch Vault", CommandGroup.SETTINGS, listOf("vault", "switch")))
            add(PaletteCommand("settings.sync", if (ctx.hasGitRemote) "Sync Vault with GitHub" else "Vault Sync Status", CommandGroup.SETTINGS, listOf("sync", "git", "github")))
            add(PaletteCommand("settings.reload", "Reload Vault from Disk", CommandGroup.SETTINGS, listOf("reload", "refresh", "disk")))
            add(PaletteCommand("settings.open", "Open Settings", CommandGroup.SETTINGS, listOf("settings", "preferences", "theme", "privacy")))
        }.filter { it.enabled }
    }

    fun filterAndRank(commands: List<PaletteCommand>, query: String): List<PaletteCommand> {
        val needle = query.trim().lowercase()
        if (needle.isEmpty()) return commands
        return commands.mapNotNull { cmd ->
            val labelLower = cmd.label.lowercase()
            val groupLower = cmd.group.label.lowercase()
            val keywordsText = cmd.keywords.joinToString(" ").lowercase()
            val rank = when {
                labelLower == needle -> 0
                labelLower.startsWith(needle) -> 1
                labelLower.contains(needle) -> 2
                keywordsText.contains(needle) -> 3
                groupLower.contains(needle) -> 4
                else -> {
                    val (fuzzyOk, _) = NoteLibraryEngine.fuzzyMatch(needle, labelLower)
                    if (fuzzyOk) 5 else return@mapNotNull null
                }
            }
            rank to cmd
        }.sortedBy { it.first }.map { it.second }
    }

    fun resolveShortcut(
        keyChar: Char?,
        keyCodeName: String,
        ctrlOrMeta: Boolean,
        shift: Boolean,
        alt: Boolean,
        textInputFocused: Boolean,
    ): HardwareShortcutAction? {
        if (alt) return null
        val lowerName = keyCodeName.lowercase()
        if (lowerName == "escape") return HardwareShortcutAction.ESCAPE
        if (ctrlOrMeta) {
            if (shift) {
                return when (keyChar?.lowercaseChar()) {
                    'i' -> HardwareShortcutAction.TOGGLE_PROPERTIES
                    'z' -> HardwareShortcutAction.REDO
                    else -> null
                }
            }
            return when (keyChar?.lowercaseChar()) {
                'k' -> HardwareShortcutAction.COMMAND_PALETTE
                'o', 'p' -> HardwareShortcutAction.QUICK_OPEN
                'f' -> HardwareShortcutAction.FIND_IN_NOTE
                'n' -> HardwareShortcutAction.NEW_NOTE
                '\\' -> HardwareShortcutAction.TOGGLE_RAW_EDITOR
                '1' -> HardwareShortcutAction.VIEW_EDITOR_ONLY
                '2' -> HardwareShortcutAction.VIEW_EDITOR_LIST
                '3' -> HardwareShortcutAction.VIEW_ALL_PANES
                's' -> HardwareShortcutAction.SAVE_NOW
                'z' -> HardwareShortcutAction.UNDO
                else -> if (lowerName == "backslash") HardwareShortcutAction.TOGGLE_RAW_EDITOR else null
            }
        }
        if (!shift && !textInputFocused) {
            return when (lowerName) {
                "arrowdown", "dpad_down" -> HardwareShortcutAction.NEXT_NOTE
                "arrowup", "dpad_up" -> HardwareShortcutAction.PREVIOUS_NOTE
                else -> null
            }
        }
        return null
    }
}
