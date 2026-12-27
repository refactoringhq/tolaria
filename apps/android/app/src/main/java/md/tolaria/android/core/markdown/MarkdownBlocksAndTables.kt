package md.tolaria.android.core.markdown

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.util.UUID

enum class TableAlignment { DEFAULT, LEFT, CENTER, RIGHT }

data class MarkdownTable(
    val key: String,
    val startLine: Int,
    val endLine: Int,
    val indent: String,
    val headers: List<String>,
    val alignments: List<TableAlignment>,
    val rows: List<List<String>>,
)

/**
 * Parses and updates GFM Markdown tables while preserving escaped pipes (`\|`),
 * explicit column alignments, indentation, and unaffected tables (B03).
 */
object MarkdownTables {
    private val dividerCellRegex = Regex("^:?-{3,}:?$")

    fun readTables(markdown: String): List<MarkdownTable> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val out = mutableListOf<MarkdownTable>()
        var i = 0
        while (i + 1 < lines.size) {
            val hLine = parseLine(lines[i])
            val dLine = parseLine(lines[i + 1])
            if (hLine != null && dLine != null &&
                hLine.second.size >= 2 &&
                hLine.second.any { it.isNotBlank() } &&
                dLine.second.size == hLine.second.size &&
                dLine.second.all { dividerCellRegex.matches(it.trim()) }
            ) {
                val colCount = hLine.second.size
                val alignments = dLine.second.map { parseAlignment(it) }
                val rows = mutableListOf<List<String>>()
                var next = i + 2
                while (next < lines.size) {
                    val rLine = parseLine(lines[next])
                    if (rLine == null || rLine.second.size <= 1) break
                    rows.add(normalizeCells(rLine.second, colCount))
                    next++
                }
                out.add(
                    MarkdownTable(
                        key = "line:$i",
                        startLine = i,
                        endLine = next - 1,
                        indent = hLine.first,
                        headers = hLine.second,
                        alignments = alignments,
                        rows = rows,
                    ),
                )
                i = next
            } else {
                i++
            }
        }
        return out
    }

    fun updateTable(
        markdown: String,
        key: String,
        headers: List<String>,
        rows: List<List<String>>,
        alignments: List<TableAlignment>? = null,
    ): Pair<String, Boolean> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val table = readTables(markdown).firstOrNull { it.key == key } ?: return markdown to false
        val serialized = serializeTable(headers, rows, alignments ?: table.alignments, table.indent)
        val nextLines = lines.take(table.startLine) + serialized.split('\n') + lines.drop(table.endLine + 1)
        return nextLines.joinToString("\n") to true
    }

    fun serializeTable(
        headers: List<String>,
        rows: List<List<String>>,
        alignments: List<TableAlignment> = emptyList(),
        indent: String = "",
    ): String {
        val colCount = maxOf(1, headers.size, rows.maxOfOrNull { it.size } ?: 0)
        val normHeaders = normalizeCells(headers, colCount)
        val normAlign = List(colCount) { idx -> alignments.getOrElse(idx) { TableAlignment.DEFAULT } }
        val normRows = rows.map { normalizeCells(it, colCount) }
        val lines = buildList {
            add(formatRow(normHeaders))
            add(formatRow(normAlign.map { formatAlignment(it) }))
            normRows.forEach { add(formatRow(it)) }
        }
        return lines.joinToString("\n") { if (indent.isEmpty()) it else "$indent$it" }
    }

    private fun parseLine(raw: String): Pair<String, List<String>>? {
        val m = Regex("^( {0,3})(\\S.*)$").matchEntire(raw) ?: return null
        val indent = m.groupValues[1]
        val content = m.groupValues[2].trim()
        val trimmed = content.removePrefix("|").removeSuffix("|")
        if (!trimmed.contains('|')) return null
        val cells = mutableListOf<String>()
        val cur = StringBuilder()
        var i = 0
        while (i < trimmed.length) {
            if (trimmed[i] == '\\' && i + 1 < trimmed.length && trimmed[i + 1] == '|') {
                cur.append('|')
                i += 2
            } else if (trimmed[i] == '|') {
                cells.add(cur.toString().trim())
                cur.clear()
                i++
            } else {
                cur.append(trimmed[i])
                i++
            }
        }
        cells.add(cur.toString().trim())
        return indent to cells
    }

    private fun parseAlignment(cell: String): TableAlignment {
        val t = cell.trim()
        return when {
            t.startsWith(':') && t.endsWith(':') -> TableAlignment.CENTER
            t.startsWith(':') -> TableAlignment.LEFT
            t.endsWith(':') -> TableAlignment.RIGHT
            else -> TableAlignment.DEFAULT
        }
    }

    private fun formatAlignment(a: TableAlignment): String = when (a) {
        TableAlignment.CENTER -> ":---:"
        TableAlignment.LEFT -> ":---"
        TableAlignment.RIGHT -> "---:"
        TableAlignment.DEFAULT -> "---"
    }

    private fun formatRow(cells: List<String>): String =
        "| " + cells.joinToString(" | ") { it.replace(Regex("\\r?\\n"), " ").replace("|", "\\|").trim() } + " |"

    private fun normalizeCells(cells: List<String>, count: Int): List<String> =
        List(count) { i -> cells.getOrElse(i) { "" }.trim() }
}

enum class SourceBlockKind { CODE, MATH, MERMAID }

data class MarkdownSourceBlock(
    val key: String,
    val kind: SourceBlockKind,
    val startLine: Int,
    val endLine: Int,
    val indent: String,
    val language: String,
    val fenceChar: Char,
    val fenceLength: Int,
    val infoRest: String,
    val content: String,
)

/**
 * Reads and updates specific code, display math (`$$`), and Mermaid blocks by source range,
 * preserving indentation, attributes, and lengthening fences if needed (B01, B02, B04).
 */
object MarkdownSourceBlocks {
    private val fenceOpenRegex = Regex("^( {0,3})(`{3,}|~{3,})(.*)$")

    fun readBlocks(markdown: String): List<MarkdownSourceBlock> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val out = mutableListOf<MarkdownSourceBlock>()
        var i = 0
        while (i < lines.size) {
            val line = lines[i]
            val mathMatch = Regex("^( {0,3})\\$\\$\\s*$").matchEntire(line)
            if (mathMatch != null) {
                val indent = mathMatch.groupValues[1]
                var close = i + 1
                val body = mutableListOf<String>()
                while (close < lines.size && !Regex("^ {0,3}\\$\\$\\s*$").matches(lines[close])) {
                    body.add(lines[close].removePrefix(indent))
                    close++
                }
                if (close < lines.size) {
                    out.add(
                        MarkdownSourceBlock(
                            key = "math:$i",
                            kind = SourceBlockKind.MATH,
                            startLine = i,
                            endLine = close,
                            indent = indent,
                            language = "math",
                            fenceChar = '$',
                            fenceLength = 2,
                            infoRest = "",
                            content = body.joinToString("\n"),
                        ),
                    )
                    i = close + 1
                    continue
                }
            }
            val fence = fenceOpenRegex.matchEntire(line)
            if (fence != null) {
                val indent = fence.groupValues[1]
                val markers = fence.groupValues[2]
                val fenceChar = markers.first()
                val fenceLen = markers.length
                val info = fence.groupValues[3].trim()
                val lang = info.substringBefore(' ').trim()
                val rest = info.substringAfter(' ', "").trim()
                var close = i + 1
                val body = mutableListOf<String>()
                val closePattern = Regex("^ {0,3}${Regex.escape(fenceChar.toString())}{$fenceLen,}\\s*$")
                while (close < lines.size && !closePattern.matches(lines[close])) {
                    body.add(lines[close].removePrefix(indent))
                    close++
                }
                if (close < lines.size && !lang.equals("tldraw", ignoreCase = true)) {
                    val kind = if (lang.equals("mermaid", ignoreCase = true)) SourceBlockKind.MERMAID else SourceBlockKind.CODE
                    out.add(
                        MarkdownSourceBlock(
                            key = "${kind.name.lowercase()}:$i",
                            kind = kind,
                            startLine = i,
                            endLine = close,
                            indent = indent,
                            language = lang.ifEmpty { "text" },
                            fenceChar = fenceChar,
                            fenceLength = fenceLen,
                            infoRest = rest,
                            content = body.joinToString("\n"),
                        ),
                    )
                    i = close + 1
                    continue
                }
            }
            i++
        }
        return out
    }

    fun updateBlock(
        markdown: String,
        key: String,
        newContent: String,
        newLanguage: String? = null,
    ): Pair<String, Boolean> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val block = readBlocks(markdown).firstOrNull { it.key == key } ?: return markdown to false
        val bodyLines = newContent.replace("\r\n", "\n").split('\n')
        val replacement = if (block.kind == SourceBlockKind.MATH) {
            buildList {
                add("${block.indent}$$")
                bodyLines.forEach { add("${block.indent}$it") }
                add("${block.indent}$$")
            }
        } else {
            val lang = (newLanguage ?: block.language).trim().ifEmpty { "text" }
            val minLen = maxOf(block.fenceLength, longestRun(newContent, block.fenceChar) + 1, 3)
            val fenceStr = block.fenceChar.toString().repeat(minLen)
            val infoSuffix = if (block.infoRest.isNotEmpty()) "$lang ${block.infoRest}" else lang
            buildList {
                add("${block.indent}$fenceStr$infoSuffix")
                bodyLines.forEach { add("${block.indent}$it") }
                add("${block.indent}$fenceStr")
            }
        }
        val next = lines.take(block.startLine) + replacement + lines.drop(block.endLine + 1)
        return next.joinToString("\n") to true
    }

    private fun longestRun(text: String, ch: Char): Int {
        var best = 0
        var run = 0
        for (c in text) {
            if (c == ch) {
                run++
                if (run > best) best = run
            } else {
                run = 0
            }
        }
        return best
    }
}

data class TldrawTextShape(
    val id: String,
    val text: String,
    val x: Double = 100.0,
    val y: Double = 100.0,
)

data class TldrawWhiteboard(
    val key: String,
    val boardId: String,
    val startLine: Int,
    val endLine: Int,
    val indent: String,
    val width: String,
    val height: String,
    val metadataSuffix: String,
    val snapshotJson: String,
)

/**
 * Reads and updates tldraw whiteboard fences, preserving unrelated records, geometry, extra attributes,
 * and supporting text-shape creation/editing/removal (B05).
 */
object TldrawWhiteboards {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = false }
    private val attrRegex = Regex("\\b([A-Za-z][\\w-]*)=(?:\"([^\"]+)\"|'([^']+)'|([^\\s]+))")

    fun readWhiteboards(markdown: String): List<TldrawWhiteboard> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val out = mutableListOf<TldrawWhiteboard>()
        var i = 0
        while (i < lines.size) {
            val open = Regex("^( {0,3})(`{3,}|~{3,})\\s*tldraw(?:\\s+(.*))?$", RegexOption.IGNORE_CASE).matchEntire(lines[i])
            if (open != null) {
                val indent = open.groupValues[1]
                val fence = open.groupValues[2]
                val meta = open.groupValues[3].trim()
                val closePattern = Regex("^ {0,3}${Regex.escape(fence.first().toString())}{${fence.length},}\\s*$")
                var close = i + 1
                val body = mutableListOf<String>()
                while (close < lines.size && !closePattern.matches(lines[close])) {
                    body.add(lines[close].removePrefix(indent))
                    close++
                }
                if (close < lines.size) {
                    val boardId = readAttr(meta, "id")
                    val height = readAttr(meta, "height").ifEmpty { "520" }
                    val width = readAttr(meta, "width")
                    val rest = meta.replace(Regex("\\b(?:id|height|width)=(?:\"[^\"]*\"|'[^']*'|[^\\s]+)"), " ")
                        .replace(Regex("\\s+"), " ").trim()
                    val snapshot = body.joinToString("\n").trim().ifEmpty { "{}" }
                    out.add(
                        TldrawWhiteboard(
                            key = boardId.ifEmpty { "line:$i" },
                            boardId = boardId,
                            startLine = i,
                            endLine = close,
                            indent = indent,
                            width = width,
                            height = height,
                            metadataSuffix = rest,
                            snapshotJson = snapshot,
                        ),
                    )
                    i = close + 1
                    continue
                }
            }
            i++
        }
        return out
    }

    fun updateWhiteboard(
        markdown: String,
        key: String,
        width: String? = null,
        height: String? = null,
        snapshotJson: String? = null,
    ): Pair<String, Boolean> {
        val lines = markdown.replace("\r\n", "\n").split('\n')
        val board = readWhiteboards(markdown).firstOrNull { it.key == key } ?: return markdown to false
        val nextW = width?.trim() ?: board.width
        val nextH = height?.trim()?.ifEmpty { "520" } ?: board.height
        val nextSnap = snapshotJson?.replace("\r\n", "\n")?.trim()?.ifEmpty { "{}" } ?: board.snapshotJson
        val fenceLen = maxOf(3, longestBackticks(nextSnap) + 1)
        val fence = "`".repeat(fenceLen)
        val attrs = buildList {
            if (board.boardId.isNotEmpty()) add("id=\"${board.boardId.replace("\"", "&quot;")}\"")
            if (nextH.isNotEmpty()) add("height=\"${nextH.replace("\"", "&quot;")}\"")
            if (nextW.isNotEmpty()) add("width=\"${nextW.replace("\"", "&quot;")}\"")
            if (board.metadataSuffix.isNotEmpty()) add(board.metadataSuffix)
        }.joinToString(" ")
        val header = "${board.indent}${fence}tldraw" + if (attrs.isNotEmpty()) " $attrs" else ""
        val nextLines = lines.take(board.startLine) +
            listOf(header) +
            nextSnap.split('\n').map { "${board.indent}$it" } +
            listOf("${board.indent}$fence") +
            lines.drop(board.endLine + 1)
        return nextLines.joinToString("\n") to true
    }

    fun extractTextShapes(snapshotJson: String): List<TldrawTextShape> {
        val root = runCatching { json.parseToJsonElement(snapshotJson).jsonObject }.getOrNull() ?: return emptyList()
        val store = (root["store"] as? JsonObject) ?: (root["document"] as? JsonObject)?.get("store") as? JsonObject ?: return emptyList()
        return store.entries.mapNotNull { (id, el) ->
            val obj = el as? JsonObject ?: return@mapNotNull null
            if (obj["typeName"]?.toString()?.trim('"') != "shape" || obj["type"]?.toString()?.trim('"') != "text") return@mapNotNull null
            val props = obj["props"] as? JsonObject
            val text = props?.get("text")?.toString()?.trim('"')?.replace("\\n", "\n").orEmpty()
            val x = obj["x"]?.toString()?.toDoubleOrNull() ?: 100.0
            val y = obj["y"]?.toString()?.toDoubleOrNull() ?: 100.0
            TldrawTextShape(id = id, text = text, x = x, y = y)
        }
    }

    fun upsertTextShape(snapshotJson: String, shape: TldrawTextShape): String {
        val root = runCatching { json.parseToJsonElement(snapshotJson).jsonObject }.getOrNull() ?: return snapshotJson
        val existingStore = (root["store"] as? JsonObject) ?: JsonObject(emptyMap())
        val shapeId = shape.id.ifBlank { "shape:${UUID.randomUUID().toString().take(8)}" }
        val existingShape = existingStore[shapeId] as? JsonObject
        val updatedProps = buildJsonObject {
            (existingShape?.get("props") as? JsonObject)?.forEach { (k, v) -> put(k, v) }
            put("text", JsonPrimitive(shape.text))
        }
        val shapeObj = buildJsonObject {
            existingShape?.forEach { (k, v) -> put(k, v) }
            put("id", JsonPrimitive(shapeId))
            put("typeName", JsonPrimitive("shape"))
            put("type", JsonPrimitive("text"))
            put("x", JsonPrimitive(shape.x))
            put("y", JsonPrimitive(shape.y))
            put("props", updatedProps)
        }
        val nextStore = buildJsonObject {
            existingStore.forEach { (k, v) -> put(k, v) }
            put(shapeId, shapeObj)
        }
        val nextRoot = buildJsonObject {
            root.forEach { (k, v) -> put(k, v) }
            put("store", nextStore)
        }
        return nextRoot.toString()
    }

    fun removeTextShape(snapshotJson: String, shapeId: String): String {
        val root = runCatching { json.parseToJsonElement(snapshotJson).jsonObject }.getOrNull() ?: return snapshotJson
        val existingStore = (root["store"] as? JsonObject) ?: return snapshotJson
        val nextStore = buildJsonObject {
            for ((k, v) in existingStore) {
                if (k == shapeId) continue
                val obj = v as? JsonObject
                // Remove affected bindings referencing this shape (B05).
                if (obj?.get("typeName")?.toString()?.trim('"') == "binding") {
                    val fromId = obj["fromId"]?.toString()?.trim('"')
                    val toId = obj["toId"]?.toString()?.trim('"')
                    if (fromId == shapeId || toId == shapeId) continue
                }
                put(k, v)
            }
        }
        val nextRoot = buildJsonObject {
            root.forEach { (k, v) -> put(k, v) }
            put("store", nextStore)
        }
        return nextRoot.toString()
    }

    private fun readAttr(meta: String, name: String): String {
        for (m in attrRegex.findAll(meta)) {
            if (m.groupValues[1] == name) {
                return m.groupValues[2].ifEmpty { m.groupValues[3] }.ifEmpty { m.groupValues[4] }
            }
        }
        return ""
    }

    private fun longestBackticks(s: String): Int {
        var best = 0
        var run = 0
        for (c in s) {
            if (c == '`') { run++; if (run > best) best = run } else run = 0
        }
        return best
    }
}
