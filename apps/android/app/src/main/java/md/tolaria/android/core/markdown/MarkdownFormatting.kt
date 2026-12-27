package md.tolaria.android.core.markdown

import java.util.UUID

/**
 * All 31 Markdown formatting actions (F01–F31) matching mobileMarkdownFormatting.ts.
 */
enum class FormatAction(val label: String) {
    BOLD("Bold"),
    ITALIC("Italic"),
    STRIKE("Strikethrough"),
    CODE("Inline code"),
    HIGHLIGHT("Highlight"),
    LINK("Link"),
    WIKILINK("Link to note"),
    HEADING1("Heading 1"),
    HEADING2("Heading 2"),
    HEADING3("Heading 3"),
    HEADING4("Heading 4"),
    HEADING5("Heading 5"),
    HEADING6("Heading 6"),
    BULLET_LIST("Bulleted list"),
    ORDERED_LIST("Numbered list"),
    TASK_LIST("Checklist"),
    INDENT("Indent"),
    OUTDENT("Outdent"),
    QUOTE("Quote"),
    PASTE_PLAIN_TEXT("Paste plain text"),
    ATTACHMENT("Attach file"),
    DIVIDER("Divider"),
    CODE_BLOCK("Code block"),
    MATH_BLOCK("Math equation"),
    MERMAID("Mermaid diagram"),
    WHITEBOARD("Whiteboard"),
    TABLE("Table"),
    TABLE_ADD_COLUMN_AFTER("Add column after"),
    TABLE_ADD_ROW_AFTER("Add row after"),
    TABLE_DELETE_COLUMN("Delete column"),
    TABLE_DELETE_ROW("Delete row"),
}

data class TextSelectionRange(val start: Int, val end: Int) {
    val min: Int get() = minOf(start, end)
    val max: Int get() = maxOf(start, end)
    val collapsed: Boolean get() = start == end
}

data class FormatEditResult(
    val text: String,
    val selection: TextSelectionRange,
)

/**
 * All 15 slash commands (S01–S15) matching MobileWysiwygSlashCommands.ts.
 */
enum class SlashCommand(val label: String, val aliases: String, val formatAction: FormatAction?) {
    PARAGRAPH("Paragraph", "text normal p", null),
    HEADING1("Heading 1", "h1 heading 1 title", FormatAction.HEADING1),
    HEADING2("Heading 2", "h2 heading 2", FormatAction.HEADING2),
    HEADING3("Heading 3", "h3 heading 3", FormatAction.HEADING3),
    HEADING4("Heading 4", "h4 heading 4", FormatAction.HEADING4),
    HEADING5("Heading 5", "h5 heading 5", FormatAction.HEADING5),
    HEADING6("Heading 6", "h6 heading 6", FormatAction.HEADING6),
    BULLET_LIST("Bulleted list", "bullet unordered list ul", FormatAction.BULLET_LIST),
    ORDERED_LIST("Numbered list", "numbered ordered list ol", FormatAction.ORDERED_LIST),
    TASK_LIST("Checklist", "todo task check list checkbox", FormatAction.TASK_LIST),
    QUOTE("Quote", "blockquote quote", FormatAction.QUOTE),
    CODE_BLOCK("Code block", "code block fence", FormatAction.CODE_BLOCK),
    DIVIDER("Divider", "divider rule separator hr", FormatAction.DIVIDER),
    TABLE("Table", "table grid", FormatAction.TABLE),
    MATH_BLOCK("Math block", "math equation latex formula", FormatAction.MATH_BLOCK),
}

data class ActiveSlashQuery(
    val start: Int,
    val end: Int,
    val query: String,
    val commands: List<SlashCommand>,
)

object MarkdownFormatting {
    private const val DEFAULT_MATH_LATEX = "\\sqrt{a^2 + b^2}"
    private const val DEFAULT_MERMAID = "flowchart TD\n    edit[\"Switch to the raw editor to edit\"]"
    private const val DEFAULT_TABLE = "| Column | Value |\n| --- | --- |\n| Item | Detail |"
    private val slashPattern = Regex("^/([A-Za-z0-9 _-]{0,48})$")

    fun apply(
        text: String,
        selection: TextSelectionRange,
        action: FormatAction,
        plainTextToPaste: String = "",
        attachmentMarkdown: String = "",
    ): FormatEditResult {
        val start = selection.min.coerceIn(0, text.length)
        val end = selection.max.coerceIn(0, text.length)
        val selected = text.substring(start, end)

        return when (action) {
            FormatAction.BOLD -> wrapInline(text, start, end, "**", "**", "bold text")
            FormatAction.ITALIC -> wrapInline(text, start, end, "*", "*", "italic text")
            FormatAction.STRIKE -> wrapInline(text, start, end, "~~", "~~", "strikethrough text")
            FormatAction.CODE -> wrapInline(text, start, end, "`", "`", "code")
            FormatAction.HIGHLIGHT -> wrapInline(text, start, end, "==", "==", "highlighted text")
            FormatAction.LINK -> applyLink(text, start, end, selected)
            FormatAction.WIKILINK -> applyWikilink(text, start, end, selected)
            FormatAction.HEADING1 -> transformLines(text, start, end) { _, line -> headingLine(line, "# ") }
            FormatAction.HEADING2 -> transformLines(text, start, end) { _, line -> headingLine(line, "## ") }
            FormatAction.HEADING3 -> transformLines(text, start, end) { _, line -> headingLine(line, "### ") }
            FormatAction.HEADING4 -> transformLines(text, start, end) { _, line -> headingLine(line, "#### ") }
            FormatAction.HEADING5 -> transformLines(text, start, end) { _, line -> headingLine(line, "##### ") }
            FormatAction.HEADING6 -> transformLines(text, start, end) { _, line -> headingLine(line, "###### ") }
            FormatAction.BULLET_LIST -> transformLines(text, start, end) { _, line -> togglePrefix(line, "- ") }
            FormatAction.ORDERED_LIST -> transformLines(text, start, end) { idx, line ->
                val prefix = "${idx + 1}. "
                if (line.isBlank()) prefix else "$prefix${line.replace(Regex("^\\d+[.)]\\s+"), "")}"
            }
            FormatAction.TASK_LIST -> transformLines(text, start, end) { _, line -> togglePrefix(line, "- [ ] ") }
            FormatAction.QUOTE -> transformLines(text, start, end) { _, line -> togglePrefix(line, "> ") }
            FormatAction.INDENT -> transformLines(text, start, end) { _, line -> "  $line" }
            FormatAction.OUTDENT -> transformLines(text, start, end) { _, line -> line.replace(Regex("^(?: {1,2}|\\t)"), "") }
            FormatAction.PASTE_PLAIN_TEXT -> {
                val next = text.substring(0, start) + plainTextToPaste + text.substring(end)
                val pos = start + plainTextToPaste.length
                FormatEditResult(next, TextSelectionRange(pos, pos))
            }
            FormatAction.ATTACHMENT -> {
                if (attachmentMarkdown.isEmpty()) FormatEditResult(text, TextSelectionRange(start, end))
                else insertBlock(text, start, end, attachmentMarkdown, selectStartOffset = null, selectLength = 0)
            }
            FormatAction.DIVIDER -> insertBlock(text, start, end, "---", selectStartOffset = null, selectLength = 0)
            FormatAction.CODE_BLOCK -> {
                val body = selected.ifEmpty { "code" }
                val block = "```text\n$body\n```"
                insertBlock(text, start, end, block, if (selected.isEmpty()) 8 else null, body.length)
            }
            FormatAction.MATH_BLOCK -> {
                val body = selected.ifEmpty { DEFAULT_MATH_LATEX }
                val block = "$$\n$body\n$$"
                insertBlock(text, start, end, block, if (selected.isEmpty()) 3 else null, body.length)
            }
            FormatAction.MERMAID -> {
                val body = selected.ifEmpty { DEFAULT_MERMAID }
                val block = "```mermaid\n$body\n```"
                insertBlock(text, start, end, block, if (selected.isEmpty()) 11 else null, body.length)
            }
            FormatAction.WHITEBOARD -> {
                // Never wrap selected text as snapshot JSON (F26).
                val boardId = UUID.randomUUID().toString()
                val block = "```tldraw id=\"$boardId\" height=\"520\"\n{}\n```"
                insertBlock(text, start, end, block, selectStartOffset = null, selectLength = 0)
            }
            FormatAction.TABLE -> {
                val colIdx = DEFAULT_TABLE.indexOf("Column")
                insertBlock(text, start, end, DEFAULT_TABLE, selectStartOffset = colIdx, selectLength = "Column".length)
            }
            FormatAction.TABLE_ADD_COLUMN_AFTER -> mutateTableAtCursor(text, start, TableCursorOp.ADD_COL)
            FormatAction.TABLE_ADD_ROW_AFTER -> mutateTableAtCursor(text, start, TableCursorOp.ADD_ROW)
            FormatAction.TABLE_DELETE_COLUMN -> mutateTableAtCursor(text, start, TableCursorOp.DEL_COL)
            FormatAction.TABLE_DELETE_ROW -> mutateTableAtCursor(text, start, TableCursorOp.DEL_ROW)
        }
    }

    fun detectSlashQuery(text: String, cursor: Int, isComposing: Boolean = false): ActiveSlashQuery? {
        if (isComposing || cursor !in 0..text.length) return null
        val lineStart = text.lastIndexOf('\n', (cursor - 1).coerceAtLeast(0)).let { if (cursor == 0) 0 else it + 1 }
        val before = text.substring(lineStart, cursor)
        val match = slashPattern.matchEntire(before) ?: return null
        val query = match.groupValues[1]
        val matching = matchingSlashCommands(query)
        return ActiveSlashQuery(start = lineStart, end = cursor, query = query, commands = matching)
    }

    fun matchingSlashCommands(query: String): List<SlashCommand> {
        val needle = query.trim().lowercase()
        if (needle.isEmpty()) return SlashCommand.entries.toList()
        return SlashCommand.entries.filter {
            "${it.label} ${it.aliases}".lowercase().contains(needle)
        }
    }

    fun applySlashCommand(text: String, slash: ActiveSlashQuery, command: SlashCommand): FormatEditResult {
        val withoutQuery = text.substring(0, slash.start) + text.substring(slash.end)
        val collapsed = TextSelectionRange(slash.start, slash.start)
        if (command == SlashCommand.PARAGRAPH) {
            return transformLines(withoutQuery, slash.start, slash.start) { _, line ->
                line.replace(Regex("^(?:#{1,6}\\s+|- \\[[ xX]\\]\\s+|[-*+]\\s+|\\d+[.)]\\s+|>\\s+)"), "")
            }
        }
        val action = command.formatAction ?: return FormatEditResult(withoutQuery, collapsed)
        return apply(withoutQuery, collapsed, action)
    }

    private fun wrapInline(
        text: String,
        start: Int,
        end: Int,
        prefix: String,
        suffix: String,
        placeholder: String,
    ): FormatEditResult {
        val selected = text.substring(start, end)
        // Toggle off if already wrapped
        if (selected.length >= prefix.length + suffix.length && selected.startsWith(prefix) && selected.endsWith(suffix)) {
            val unwrapped = selected.substring(prefix.length, selected.length - suffix.length)
            val next = text.substring(0, start) + unwrapped + text.substring(end)
            return FormatEditResult(next, TextSelectionRange(start, start + unwrapped.length))
        }
        if (start >= prefix.length && end + suffix.length <= text.length &&
            text.substring(start - prefix.length, start) == prefix &&
            text.substring(end, end + suffix.length) == suffix
        ) {
            val next = text.substring(0, start - prefix.length) + selected + text.substring(end + suffix.length)
            val newStart = start - prefix.length
            return FormatEditResult(next, TextSelectionRange(newStart, newStart + selected.length))
        }
        val inner = selected.ifEmpty { placeholder }
        val replacement = "$prefix$inner$suffix"
        val next = text.substring(0, start) + replacement + text.substring(end)
        val sel = if (selected.isNotEmpty()) {
            val pos = start + replacement.length
            TextSelectionRange(pos, pos)
        } else {
            TextSelectionRange(start + prefix.length, start + prefix.length + inner.length)
        }
        return FormatEditResult(next, sel)
    }

    private fun applyLink(text: String, start: Int, end: Int, selected: String): FormatEditResult {
        val trimmed = selected.trim()
        return if (trimmed.isEmpty()) {
            val replacement = "[link text](https://)"
            val next = text.substring(0, start) + replacement + text.substring(end)
            FormatEditResult(next, TextSelectionRange(start + 1, start + 1 + "link text".length))
        } else {
            val escaped = trimmed.replace("\\", "\\\\").replace("[", "\\[").replace("]", "\\]")
            val replacement = "[$escaped](https://)"
            val next = text.substring(0, start) + replacement + text.substring(end)
            val urlStart = start + escaped.length + 3
            FormatEditResult(next, TextSelectionRange(urlStart, urlStart + "https://".length))
        }
    }

    private fun applyWikilink(text: String, start: Int, end: Int, selected: String): FormatEditResult {
        val trimmed = selected.trim()
        val replacement = if (trimmed.isEmpty()) "[[" else "[[$trimmed]]"
        val next = text.substring(0, start) + replacement + text.substring(end)
        val pos = start + replacement.length
        return FormatEditResult(next, TextSelectionRange(pos, pos))
    }

    private fun transformLines(
        text: String,
        start: Int,
        end: Int,
        transform: (Int, String) -> String,
    ): FormatEditResult {
        val lineStart = if (start == 0) 0 else text.lastIndexOf('\n', start - 1) + 1
        val lineEnd = text.indexOf('\n', end).let { if (it == -1) text.length else it }
        val segment = text.substring(lineStart, lineEnd)
        val replacement = segment.split('\n').mapIndexed(transform).joinToString("\n")
        val next = text.substring(0, lineStart) + replacement + text.substring(lineEnd)
        val pos = lineStart + replacement.length
        return FormatEditResult(next, TextSelectionRange(pos, pos))
    }

    private fun headingLine(line: String, marker: String): String {
        if (line.isBlank()) return marker
        if (line.startsWith(marker)) return line.removePrefix(marker)
        return "$marker${line.replace(Regex("^#{1,6}\\s+"), "")}"
    }

    private fun togglePrefix(line: String, marker: String): String {
        if (line.isBlank()) return marker
        if (line.startsWith(marker)) return line.removePrefix(marker)
        return "$marker$line"
    }

    private fun insertBlock(
        text: String,
        start: Int,
        end: Int,
        block: String,
        selectStartOffset: Int?,
        selectLength: Int,
    ): FormatEditResult {
        val before = when {
            start == 0 || text.substring(0, start).endsWith("\n\n") -> ""
            text.substring(0, start).endsWith("\n") -> "\n"
            else -> "\n\n"
        }
        val after = when {
            end >= text.length || text.substring(end).startsWith("\n\n") -> ""
            text.substring(end).startsWith("\n") -> "\n"
            else -> "\n\n"
        }
        val replacement = "$before$block$after"
        val next = text.substring(0, start) + replacement + text.substring(end)
        val sel = if (selectStartOffset != null) {
            val s = start + before.length + selectStartOffset
            TextSelectionRange(s, s + selectLength)
        } else {
            val pos = start + replacement.length
            TextSelectionRange(pos, pos)
        }
        return FormatEditResult(next, sel)
    }

    private enum class TableCursorOp { ADD_COL, ADD_ROW, DEL_COL, DEL_ROW }

    private fun mutateTableAtCursor(text: String, cursor: Int, op: TableCursorOp): FormatEditResult {
        val normalized = text.replace("\r\n", "\n")
        val lineIndex = normalized.substring(0, cursor.coerceIn(0, normalized.length)).count { it == '\n' }
        val table = MarkdownTables.readTables(normalized).firstOrNull { lineIndex in it.startLine..it.endLine }
            ?: return FormatEditResult(text, TextSelectionRange(cursor, cursor))

        val lineStart = normalized.lastIndexOf('\n', (cursor - 1).coerceAtLeast(0)) + 1
        val colOffset = cursor - lineStart
        val currentLine = normalized.lines().getOrElse(lineIndex) { "" }
        val colIndex = (currentLine.take(colOffset.coerceAtLeast(0)).count { it == '|' } - 1)
            .coerceIn(0, (table.headers.size - 1).coerceAtLeast(0))
        val bodyRowIdx = (lineIndex - table.startLine - 2).coerceIn(-1, table.rows.lastIndex)

        val headers = table.headers.toMutableList()
        val alignments = table.alignments.toMutableList()
        val rows = table.rows.map { it.toMutableList() }.toMutableList()

        when (op) {
            TableCursorOp.ADD_COL -> {
                val insertAt = (colIndex + 1).coerceAtMost(headers.size)
                headers.add(insertAt, "Column ${headers.size + 1}")
                alignments.add(insertAt, TableAlignment.DEFAULT)
                rows.forEach { it.add(insertAt, "") }
            }
            TableCursorOp.ADD_ROW -> {
                val insertAt = if (bodyRowIdx < 0) 0 else (bodyRowIdx + 1).coerceAtMost(rows.size)
                rows.add(insertAt, MutableList(headers.size) { "" })
            }
            TableCursorOp.DEL_COL -> {
                if (headers.size <= 1) return FormatEditResult(text, TextSelectionRange(cursor, cursor))
                headers.removeAt(colIndex)
                if (colIndex in alignments.indices) alignments.removeAt(colIndex)
                rows.forEach { if (colIndex in it.indices) it.removeAt(colIndex) }
            }
            TableCursorOp.DEL_ROW -> {
                if (bodyRowIdx !in rows.indices) return FormatEditResult(text, TextSelectionRange(cursor, cursor))
                rows.removeAt(bodyRowIdx)
            }
        }
        val (updated, ok) = MarkdownTables.updateTable(normalized, table.key, headers, rows, alignments)
        if (!ok) return FormatEditResult(text, TextSelectionRange(cursor, cursor))
        val clamped = cursor.coerceIn(0, updated.length)
        return FormatEditResult(updated, TextSelectionRange(clamped, clamped))
    }
}
