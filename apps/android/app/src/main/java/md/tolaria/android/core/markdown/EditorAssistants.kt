package md.tolaria.android.core.markdown

import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.model.Note

data class ExtractedTaskItem(
    val bodyLineIndex: Int,
    val text: String,
    val completed: Boolean,
)

/**
 * Exact task checkbox toggle preserving CRLF, YAML offsets, and unrelated bytes (E09),
 * plus cross-note task extraction & progress ring counting.
 */
object TaskCheckboxEditor {
    private val lineSplitRegex = Regex("(?<=\\r\\n|\\n|\\r)|(?=\\r\\n|\\n|\\r)")
    private val taskRegex = Regex("^(\\s*[-*]\\s+\\[)([ xX])(\\]\\s+.*)$")
    private val taskExtractRegex = Regex("^\\s*[-*]\\s+\\[([ xX])\\]\\s*(.*)$")

    fun extractTasks(content: String): List<ExtractedTaskItem> {
        val body = FrontmatterParser.parse(content).body
        val out = mutableListOf<ExtractedTaskItem>()
        var inFence = false
        body.lines().forEachIndexed { idx, line ->
            val trimmed = line.trim()
            if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
                inFence = !inFence
                return@forEachIndexed
            }
            if (inFence) return@forEachIndexed
            val m = taskExtractRegex.matchEntire(line) ?: return@forEachIndexed
            val done = m.groupValues[1].equals("x", ignoreCase = true)
            val label = NoteDeriver.stripInlineMarkdown(m.groupValues[2]).trim()
            out.add(ExtractedTaskItem(bodyLineIndex = idx, text = label.ifEmpty { "Untitled task" }, completed = done))
        }
        return out
    }

    fun progressFor(content: String?): Pair<Int, Int> {
        if (content.isNullOrBlank()) return 0 to 0
        val tasks = extractTasks(content)
        if (tasks.isEmpty()) return 0 to 0
        return tasks.count { it.completed } to tasks.size
    }

    fun toggleAtBodyLine(content: String, bodyLineIndex: Int): String? {
        if (bodyLineIndex < 0) return null
        val parsed = FrontmatterParser.parse(content)
        val prefixLen = content.length - parsed.body.length
        val offsetLines = if (prefixLen == 0) 0 else countLines(content.substring(0, prefixLen))
        return toggleAtAbsoluteLine(content, bodyLineIndex + offsetLines)
    }

    fun toggleAtAbsoluteLine(content: String, lineIndex: Int): String? {
        if (lineIndex < 0) return null
        val parts = splitPreservingLineEndings(content).toMutableList()
        if (lineIndex !in parts.indices) return null
        val (lineText, eol) = parts[lineIndex]
        val match = taskRegex.matchEntire(lineText) ?: return null
        val nextMark = if (match.groupValues[2] == " ") "x" else " "
        parts[lineIndex] = "${match.groupValues[1]}$nextMark${match.groupValues[3]}" to eol
        return parts.joinToString("") { it.first + it.second }
    }

    private fun countLines(prefix: String): Int {
        var count = 0
        var i = 0
        while (i < prefix.length) {
            when (prefix[i]) {
                '\r' -> {
                    count++
                    i += if (i + 1 < prefix.length && prefix[i + 1] == '\n') 2 else 1
                }
                '\n' -> { count++; i++ }
                else -> i++
            }
        }
        return count
    }

    private fun splitPreservingLineEndings(text: String): List<Pair<String, String>> {
        val out = mutableListOf<Pair<String, String>>()
        var start = 0
        var i = 0
        while (i < text.length) {
            if (text[i] == '\r') {
                val eol = if (i + 1 < text.length && text[i + 1] == '\n') "\r\n" else "\r"
                out.add(text.substring(start, i) to eol)
                i += eol.length
                start = i
            } else if (text[i] == '\n') {
                out.add(text.substring(start, i) to "\n")
                i++
                start = i
            } else {
                i++
            }
        }
        out.add(text.substring(start) to "")
        return out
    }
}

data class FindOptions(
    val caseSensitive: Boolean = false,
    val regex: Boolean = false,
)

data class FindMatch(
    val start: Int,
    val end: Int,
    val text: String,
    val groups: List<String> = emptyList(),
)

data class FindSnapshot(
    val matches: List<FindMatch>,
    val activeIndex: Int,
    val error: String? = null,
) {
    val activeMatch: FindMatch? get() = matches.getOrNull(activeIndex)
    val matchCount: Int get() = matches.size
}

/**
 * Find & Replace with case-sensitive, safe regex with capture groups, wrap-around navigation,
 * single replace, and replace all (E10).
 */
object EditorFindEngine {
    fun search(content: String, query: String, options: FindOptions, activeIndex: Int = 0): FindSnapshot {
        if (query.isEmpty()) return FindSnapshot(emptyList(), 0, null)
        if (options.regex) {
            if (!SavedViewsEngine.isSafeUserRegex(query)) {
                return FindSnapshot(emptyList(), 0, "Invalid or unsafe regular expression")
            }
            val regexOpts = if (options.caseSensitive) emptySet() else setOf(RegexOption.IGNORE_CASE)
            val compiled = runCatching { Regex(query, regexOpts) }.getOrElse {
                return FindSnapshot(emptyList(), 0, "Invalid regular expression")
            }
            val matches = compiled.findAll(content)
                .filter { it.value.isNotEmpty() }
                .take(2000)
                .map { m -> FindMatch(m.range.first, m.range.last + 1, m.value, m.groupValues) }
                .toList()
            val clamped = if (matches.isEmpty()) 0 else activeIndex.coerceIn(0, matches.lastIndex)
            return FindSnapshot(matches, clamped, null)
        }
        val matches = mutableListOf<FindMatch>()
        var idx = content.indexOf(query, startIndex = 0, ignoreCase = !options.caseSensitive)
        while (idx >= 0 && matches.size < 2000) {
            matches.add(FindMatch(idx, idx + query.length, content.substring(idx, idx + query.length)))
            idx = content.indexOf(query, startIndex = idx + query.length, ignoreCase = !options.caseSensitive)
        }
        val clamped = if (matches.isEmpty()) 0 else activeIndex.coerceIn(0, matches.lastIndex)
        return FindSnapshot(matches, clamped, null)
    }

    fun nextIndex(currentIndex: Int, count: Int, delta: Int): Int {
        if (count <= 0) return 0
        return ((currentIndex + delta) % count + count) % count
    }

    fun replaceActive(
        content: String,
        query: String,
        replacement: String,
        options: FindOptions,
        activeIndex: Int,
    ): String? {
        val snap = search(content, query, options, activeIndex)
        val match = snap.activeMatch ?: return null
        val expanded = expandReplacement(match, replacement, options.regex)
        return content.substring(0, match.start) + expanded + content.substring(match.end)
    }

    fun replaceAll(
        content: String,
        query: String,
        replacement: String,
        options: FindOptions,
    ): String? {
        val snap = search(content, query, options, 0)
        if (snap.error != null || snap.matches.isEmpty()) return null
        var result = content
        for (match in snap.matches.asReversed()) {
            val expanded = expandReplacement(match, replacement, options.regex)
            result = result.substring(0, match.start) + expanded + result.substring(match.end)
        }
        return result
    }

    private fun expandReplacement(match: FindMatch, replacement: String, regex: Boolean): String {
        if (!regex) return replacement
        return Regex("\\$(\\d+)").replace(replacement) { m ->
            val groupIdx = m.groupValues[1].toIntOrNull() ?: return@replace m.value
            match.groups.getOrElse(groupIdx) { "" }
        }
    }
}

data class OutlineItem(
    val id: String,
    val level: Int,
    val title: String,
    val bodyLineIndex: Int,
    val children: MutableList<OutlineItem> = mutableListOf(),
)

/**
 * Builds nested Table of Contents skipping a duplicate title H1 and tracking source line anchors (E11).
 */
object TableOfContentsBuilder {
    private val headingRegex = Regex("^(#{1,6})\\s+(.+?)\\s*#*\\s*$")

    fun build(noteTitle: String, rawContent: String): OutlineItem {
        val body = FrontmatterParser.parse(rawContent).body
        val title = noteTitle.trim().ifEmpty { "Untitled" }
        val root = OutlineItem(id = "toc-title", level = 1, title = title, bodyLineIndex = 0)
        val stack = mutableListOf(root)
        var visibleIdx = 0
        var seenFirstHeading = false
        var inFence = false

        body.lines().forEachIndexed { lineIdx, line ->
            val trimmed = line.trim()
            if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
                inFence = !inFence
                return@forEachIndexed
            }
            if (inFence) return@forEachIndexed
            val match = headingRegex.matchEntire(trimmed) ?: return@forEachIndexed
            val level = match.groupValues[1].length
            val headingTitle = NoteDeriver.stripInlineMarkdown(match.groupValues[2])
            if (headingTitle.isEmpty()) return@forEachIndexed

            val skipDuplicate = !seenFirstHeading && level == 1 &&
                headingTitle.replace(Regex("\\s+"), " ").equals(title.replace(Regex("\\s+"), " "), ignoreCase = true)
            seenFirstHeading = true
            if (skipDuplicate) return@forEachIndexed

            val item = OutlineItem(
                id = "toc-heading-$visibleIdx",
                level = level,
                title = headingTitle,
                bodyLineIndex = lineIdx,
            )
            visibleIdx++
            val parent = stack.lastOrNull { it.level < level } ?: root
            parent.children.add(item)
            while (stack.size > level) stack.removeAt(stack.lastIndex)
            stack.add(item)
        }
        return root
    }

    fun flatten(root: OutlineItem): List<OutlineItem> = buildList {
        fun visit(item: OutlineItem) {
            add(item)
            item.children.forEach(::visit)
        }
        visit(root)
    }
}

enum class InlineCompletionKind { WIKILINK, PERSON_MENTION, EMOJI }

data class InlineCompletionSuggestion(
    val id: String,
    val label: String,
    val subtitle: String? = null,
    val insertValue: String,
)

data class ActiveInlineCompletion(
    val kind: InlineCompletionKind,
    val start: Int,
    val cursor: Int,
    val query: String,
    val suggestions: List<InlineCompletionSuggestion>,
)

data class EmojiEntry(val emoji: String, val name: String, val group: String)

/**
 * Inline autocomplete for `[[` wikilinks (min 2 chars, cap 10, disambiguated titles),
 * `@` Person mentions (trailing space if needed), and `:` emoji shortcodes (cap 80) (E12, E13).
 */
object InlineAutocompleteEngine {
    val emojiCatalog: List<EmojiEntry> = listOf(
        EmojiEntry("😀", "grinning face smile happy", "Smileys"),
        EmojiEntry("😊", "smiling face happy blush", "Smileys"),
        EmojiEntry("🎉", "party popper tada celebrate", "Activities"),
        EmojiEntry("🚀", "rocket launch ship", "Travel"),
        EmojiEntry("💡", "light bulb idea", "Objects"),
        EmojiEntry("🔥", "fire hot flame", "Travel"),
        EmojiEntry("✅", "check mark button done green", "Symbols"),
        EmojiEntry("⭐", "star favorite gold", "Travel"),
        EmojiEntry("❤️", "red heart love", "Smileys"),
        EmojiEntry("📝", "memo note writing edit", "Objects"),
        EmojiEntry("📚", "books library reading", "Objects"),
        EmojiEntry("📖", "open book read", "Objects"),
        EmojiEntry("📅", "calendar date meeting schedule", "Objects"),
        EmojiEntry("📌", "pushpin pin", "Objects"),
        EmojiEntry("📍", "round pushpin place location", "Objects"),
        EmojiEntry("📁", "file folder directory", "Objects"),
        EmojiEntry("🔗", "link chain wikilink", "Objects"),
        EmojiEntry("⚙️", "gear settings config", "Objects"),
        EmojiEntry("🔍", "magnifying glass search find", "Objects"),
        EmojiEntry("✨", "sparkles magic highlight", "Activities"),
        EmojiEntry("🎯", "bullseye target goal", "Activities"),
        EmojiEntry("🧠", "brain thinking knowledge", "People"),
        EmojiEntry("👋", "waving hand hello wave", "People"),
        EmojiEntry("👍", "thumbs up ok yes", "People"),
        EmojiEntry("👎", "thumbs down no", "People"),
        EmojiEntry("🙏", "folded hands thanks please", "People"),
        EmojiEntry("💪", "flexed biceps strong", "People"),
        EmojiEntry("🏔️", "snow capped mountain alps dolomites", "Travel"),
        EmojiEntry("🌊", "water wave ocean coast", "Travel"),
        EmojiEntry("🌲", "evergreen tree forest nature", "Nature"),
        EmojiEntry("☀️", "sun sunny light", "Nature"),
        EmojiEntry("🌙", "crescent moon dark night", "Nature"),
        EmojiEntry("☕", "hot beverage coffee morning", "Food"),
        EmojiEntry("🍕", "pizza food", "Food"),
        EmojiEntry("🎨", "artist palette design art", "Activities"),
        EmojiEntry("📷", "camera photo film", "Objects"),
        EmojiEntry("💻", "laptop computer code", "Objects"),
        EmojiEntry("📱", "mobile phone android", "Objects"),
        EmojiEntry("🔒", "locked security private", "Objects"),
        EmojiEntry("🔑", "key password auth", "Objects"),
        EmojiEntry("⚡", "high voltage lightning fast", "Nature"),
        EmojiEntry("⚠️", "warning alert caution", "Symbols"),
        EmojiEntry("❌", "cross mark cancel close", "Symbols"),
        EmojiEntry("➕", "plus add new", "Symbols"),
        EmojiEntry("➡️", "right arrow next", "Symbols"),
        EmojiEntry("⬅️", "left arrow back", "Symbols"),
        EmojiEntry("🏁", "chequered flag finish", "Flags"),
        EmojiEntry("🇮🇹", "flag italy", "Flags"),
    )

    fun detect(text: String, cursor: Int, notes: List<Note>, isComposing: Boolean = false): ActiveInlineCompletion? {
        if (isComposing || cursor !in 0..text.length) return null
        val before = text.substring(0, cursor)

        // 1. Wikilinks `[[` (priority over @ and :)
        val wikiIdx = before.lastIndexOf("[[")
        if (wikiIdx >= 0) {
            val query = before.substring(wikiIdx + 2)
            if (!query.contains(']') && !query.contains('\n')) {
                if (query.length >= 2) {
                    val suggestions = wikilinkSuggestions(notes, query)
                    return ActiveInlineCompletion(InlineCompletionKind.WIKILINK, wikiIdx, cursor, query, suggestions)
                }
                return null
            }
        }

        // 2. Person mention `@`
        val atIdx = before.lastIndexOf('@')
        if (atIdx >= 0 && hasBoundary(before, atIdx)) {
            val query = before.substring(atIdx + 1)
            if (query.isNotEmpty() && !query.contains('@') && !query.contains(']') && !query.any { it.isWhitespace() }) {
                val people = notes.filter { !it.archived && it.type.equals("Person", ignoreCase = true) }
                val ranked = NoteLibraryEngine.quickOpen(people, query, maxResults = 10)
                if (ranked.isNotEmpty()) {
                    val suggestions = toDisambiguatedSuggestions(ranked)
                    return ActiveInlineCompletion(InlineCompletionKind.PERSON_MENTION, atIdx, cursor, query, suggestions)
                }
            }
        }

        // 3. Emoji shortcode `:`
        val colonIdx = before.lastIndexOf(':')
        if (colonIdx >= 0 && hasBoundary(before, colonIdx)) {
            val query = before.substring(colonIdx + 1)
            if (query.isNotEmpty() && !query.contains(':') && !query.any { it.isWhitespace() }) {
                val needle = query.lowercase()
                val matches = emojiCatalog
                    .filter { it.name.lowercase().contains(needle) }
                    .sortedBy { if (it.name.lowercase().startsWith(needle)) 0 else 1 }
                    .take(80)
                    .map { InlineCompletionSuggestion(it.emoji, "${it.emoji}  ${it.name.substringBefore(' ')}", it.group, it.emoji) }
                if (matches.isNotEmpty()) {
                    return ActiveInlineCompletion(InlineCompletionKind.EMOJI, colonIdx, cursor, query, matches)
                }
            }
        }
        return null
    }

    fun wikilinkSuggestions(notes: List<Note>, query: String): List<InlineCompletionSuggestion> {
        if (query.length < 2) return emptyList()
        val ranked = NoteLibraryEngine.quickOpen(notes.filter { !it.archived }, query, maxResults = 10)
            .distinctBy { it.relativePath }
        return toDisambiguatedSuggestions(ranked)
    }

    fun applySuggestion(
        text: String,
        completion: ActiveInlineCompletion,
        suggestion: InlineCompletionSuggestion,
    ): FormatEditResult {
        val nextChar = text.getOrNull(completion.cursor)
        val replacement = when (completion.kind) {
            InlineCompletionKind.WIKILINK -> "[[${suggestion.insertValue}]]"
            InlineCompletionKind.PERSON_MENTION ->
                "[[${suggestion.insertValue}]]" + if (nextChar?.isWhitespace() == true) "" else " "
            InlineCompletionKind.EMOJI -> suggestion.insertValue
        }
        val next = text.substring(0, completion.start) + replacement + text.substring(completion.cursor)
        val pos = completion.start + replacement.length
        return FormatEditResult(next, TextSelectionRange(pos, pos))
    }

    private fun toDisambiguatedSuggestions(notes: List<Note>): List<InlineCompletionSuggestion> {
        val titleCounts = notes.groupingBy { it.title.lowercase() }.eachCount()
        return notes.map { note ->
            val duplicate = (titleCounts[note.title.lowercase()] ?: 0) > 1
            val subtitle = if (duplicate || note.folderPath.isNotEmpty()) note.relativePath else note.type
            InlineCompletionSuggestion(
                id = note.id,
                label = note.title,
                subtitle = subtitle,
                insertValue = WikilinkResolver.targetForNote(note),
            )
        }
    }

    private fun hasBoundary(text: String, idx: Int): Boolean {
        if (idx == 0) return true
        val prev = text[idx - 1]
        return prev.isWhitespace() || prev in setOf('(', '[', '{', ':', '>', ',', '-')
    }
}

/**
 * Typing input transforms around collapsed caret (E19):
 * arrow ligatures (`->`, `<-`, `<->`, respecting backslash escapes `\->`),
 * inline math validation excluding currency prose (`$10K ...`).
 */
object InputTransformEngine {
    fun applyTypingTransforms(
        text: String,
        cursor: Int,
        isComposing: Boolean = false,
        insideCodeSpan: Boolean = false,
    ): FormatEditResult? {
        if (isComposing || insideCodeSpan || cursor !in 0..text.length) return null
        val before = text.substring(0, cursor)
        val after = text.substring(cursor)

        // Check if cursor is inside an inline code span on the current line
        val lineStart = before.lastIndexOf('\n') + 1
        val ticksBefore = before.substring(lineStart).count { it == '`' }
        if (ticksBefore % 2 == 1) return null

        val arrowChange: Pair<Int, String>? = when {
            before.endsWith("\\<->") -> 4 to "<->"
            before.endsWith("\\->") -> 3 to "->"
            before.endsWith("\\<-") -> 3 to "<-"
            before.endsWith("<->") -> 3 to "↔"
            before.endsWith("←>") -> 2 to "↔"
            before.endsWith("->") -> 2 to "→"
            before.endsWith("<-") -> 2 to "←"
            else -> null
        }
        if (arrowChange != null) {
            val (removeLen, insert) = arrowChange
            val nextBefore = before.dropLast(removeLen) + insert
            return FormatEditResult(nextBefore + after, TextSelectionRange(nextBefore.length, nextBefore.length))
        }
        return null
    }

    fun isValidInlineMath(latex: String): Boolean {
        if (latex.isBlank() || latex.first().isWhitespace() || latex.last().isWhitespace()) return false
        // Exclude ordinary currency/financial prose like "$50K in revenue"
        if (Regex("^\\d[\\d,]*(?:\\.\\d+)?[KMBT%](?:[,.)]|\\s).*\\s[A-Za-z]{2,}", RegexOption.IGNORE_CASE).containsMatchIn(latex.trim())) {
            return false
        }
        return true
    }
}
