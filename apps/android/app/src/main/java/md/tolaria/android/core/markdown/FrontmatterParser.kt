package md.tolaria.android.core.markdown

import md.tolaria.android.model.PropertyValue

sealed interface FrontmatterScalar {
    data class Text(val value: String, val wasQuoted: Boolean = false) : FrontmatterScalar
    data class Num(val value: Double) : FrontmatterScalar
    data class Bool(val value: Boolean) : FrontmatterScalar
    data object NullVal : FrontmatterScalar

    fun asStringOrNull(): String? = when (this) {
        is Text -> value
        is Num -> if (value == value.toLong().toDouble()) value.toLong().toString() else value.toString()
        is Bool -> value.toString()
        NullVal -> null
    }
}

sealed interface FrontmatterValue {
    data class Scalar(val scalar: FrontmatterScalar) : FrontmatterValue
    data class ListValue(val items: List<FrontmatterScalar>) : FrontmatterValue
}

data class ParsedMarkdownDocument(
    val frontmatter: LinkedHashMap<String, FrontmatterValue>,
    val body: String,
    val rawFrontmatter: String?,
    val hasFrontmatter: Boolean,
    val malformed: Boolean,
    val lineEnding: String,
)

object FrontmatterParser {
    private val openRegex = Regex("^---(\\r?\\n)")
    private val closeRegex = Regex("\\r?\\n---(?:\\r?\\n|$)")
    private val numericRegex = Regex("^-?\\d+(?:\\.\\d+)?$")

    fun parse(content: String): ParsedMarkdownDocument {
        val lineEnding = if (content.contains("\r\n")) "\r\n" else "\n"
        val openMatch = openRegex.find(content)
            ?: return ParsedMarkdownDocument(LinkedHashMap(), content, null, false, false, lineEnding)

        val rest = content.substring(openMatch.range.last + 1)
        val closeMatch = closeRegex.find(rest)
            ?: return ParsedMarkdownDocument(LinkedHashMap(), content, rest, true, true, lineEnding)

        val rawFm = rest.substring(0, closeMatch.range.first)
        val body = rest.substring(closeMatch.range.last + 1)
        val (map, malformed) = parseLines(rawFm.split(Regex("\\r?\\n")))
        return ParsedMarkdownDocument(map, body, rawFm, true, malformed, lineEnding)
    }

    private data class BlockState(val key: String, val folded: Boolean, val lines: MutableList<String> = mutableListOf())

    private fun parseLines(lines: List<String>): Pair<LinkedHashMap<String, FrontmatterValue>, Boolean> {
        val map = LinkedHashMap<String, FrontmatterValue>()
        var malformed = false
        var block: BlockState? = null
        var listKey: String? = null
        val listItems = mutableListOf<FrontmatterScalar>()
        var nestedIndentKey: String? = null

        fun flushBlock() {
            val active = block ?: return
            val value = formatBlock(active)
            assign(map, active.key, FrontmatterValue.Scalar(FrontmatterScalar.Text(value)))
            block = null
        }

        fun flushList() {
            val key = listKey ?: return
            if (listItems.isNotEmpty()) {
                val fv = if (listItems.size == 1) {
                    FrontmatterValue.Scalar(listItems.first())
                } else {
                    FrontmatterValue.ListValue(listItems.toList())
                }
                assign(map, key, fv)
            }
            listKey = null
            listItems.clear()
        }

        for (line in lines) {
            if (block != null) {
                if (line.isBlank() || line.startsWith(" ") || line.startsWith("\t")) {
                    block!!.lines.add(line)
                    continue
                } else {
                    flushBlock()
                }
            }

            val listMatch = Regex("^\\s+-\\s+(.*)$").matchEntire(line)
            if (listKey != null && listMatch != null) {
                listItems.add(parseScalar(listMatch.groupValues[1].trim()))
                continue
            }

            if (nestedIndentKey != null && (line.isBlank() || line.startsWith(" ") || line.startsWith("\t"))) {
                continue
            }
            nestedIndentKey = null

            flushList()
            if (line.isBlank() || line.trimStart().startsWith("#")) continue

            val kv = parseKeyValueLine(line)
            if (kv == null) {
                malformed = true
                continue
            }

            val (key, rawVal) = kv
            when {
                rawVal == "|" || rawVal == ">" -> {
                    if (SystemMetadata.normalizeKey(key) == "template") {
                        block = BlockState(key, folded = rawVal == ">")
                    } else {
                        nestedIndentKey = key
                    }
                }
                rawVal.isEmpty() -> {
                    assign(map, key, FrontmatterValue.Scalar(FrontmatterScalar.Text("")))
                    listKey = key
                    nestedIndentKey = key
                }
                isInlineArray(rawVal) -> {
                    val items = splitInlineArray(rawVal.substring(1, rawVal.length - 1))
                        .filter { it.isNotBlank() }
                        .map { parseScalar(it.trim()) }
                    val fv = when (items.size) {
                        0 -> FrontmatterValue.ListValue(emptyList())
                        1 -> FrontmatterValue.Scalar(items.first())
                        else -> FrontmatterValue.ListValue(items)
                    }
                    assign(map, key, fv)
                }
                else -> {
                    assign(map, key, FrontmatterValue.Scalar(parseScalar(rawVal)))
                }
            }
        }

        flushBlock()
        flushList()
        return map to malformed
    }

    private fun formatBlock(block: BlockState): String {
        val minIndent = block.lines.filter { it.isNotBlank() }
            .minOfOrNull { line -> line.indexOfFirst { !it.isWhitespace() }.coerceAtLeast(0) } ?: 0
        val stripped = block.lines.map { if (it.isBlank()) "" else it.drop(minIndent) }
        if (!block.folded) return stripped.joinToString("\n").trimEnd('\n')
        val out = StringBuilder()
        for (line in stripped) {
            when {
                line.isEmpty() -> if (out.isNotEmpty() && !out.endsWith("\n")) out.append('\n')
                out.isEmpty() || out.endsWith("\n") -> out.append(line)
                else -> out.append(' ').append(line)
            }
        }
        return out.toString()
    }

    private fun assign(map: LinkedHashMap<String, FrontmatterValue>, key: String, value: FrontmatterValue) {
        val canonical = SystemMetadata.canonicalKey(key)
        val existingKey = map.keys.firstOrNull { SystemMetadata.canonicalKey(it) == canonical }
        if (existingKey != null && existingKey != key) {
            map.remove(existingKey)
        }
        map[key] = value
    }

    private fun parseKeyValueLine(line: String): Pair<String, String>? {
        if (line.isEmpty() || line[0] == ' ' || line[0] == '\t') return null
        if (line[0] == '"' || line[0] == '\'') {
            val quote = line[0]
            val endQuote = findClosingQuote(line, quote)
            if (endQuote == -1) return null
            val remainder = line.substring(endQuote + 1)
            val colonIdx = remainder.indexOf(':')
            if (colonIdx == -1 || remainder.substring(0, colonIdx).isNotBlank()) return null
            val unquotedKey = unquote(line.substring(1, endQuote), quote)
            val value = remainder.substring(colonIdx + 1).trim()
            return unquotedKey to value
        }
        val colonIdx = line.indexOf(':')
        if (colonIdx <= 0) return null
        val key = line.substring(0, colonIdx).trim()
        if (key.isEmpty() || key.contains('"') || key.contains('\'')) return null
        return key to line.substring(colonIdx + 1).trim()
    }

    private fun findClosingQuote(line: String, quote: Char): Int {
        var idx = 1
        while (idx < line.length) {
            if (line[idx] == '\\' && quote == '"') {
                idx += 2
                continue
            }
            if (line[idx] == quote) return idx
            idx++
        }
        return -1
    }

    private fun isInlineArray(value: String): Boolean =
        value.startsWith("[") && value.endsWith("]") && !value.startsWith("[[")

    private fun splitInlineArray(inner: String): List<String> {
        val items = mutableListOf<String>()
        var quote: Char? = null
        var start = 0
        var i = 0
        while (i < inner.length) {
            val ch = inner[i]
            if (ch == '\\' && quote == '"') {
                i += 2
                continue
            }
            if (ch == '"' || ch == '\'') {
                quote = if (quote == ch) null else quote ?: ch
            } else if (ch == ',' && quote == null) {
                items.add(inner.substring(start, i))
                start = i + 1
            }
            i++
        }
        items.add(inner.substring(start))
        return items
    }

    fun parseScalar(raw: String): FrontmatterScalar {
        val trimmed = raw.trim()
        if (trimmed.equals("null", ignoreCase = true) || trimmed == "~") return FrontmatterScalar.NullVal
        val quote = if (trimmed.length >= 2 && (trimmed.first() == '"' || trimmed.first() == '\'') && trimmed.last() == trimmed.first()) {
            trimmed.first()
        } else null
        val clean = if (quote != null) unquote(trimmed.substring(1, trimmed.length - 1), quote) else trimmed
        if (quote != null) {
            return FrontmatterScalar.Text(clean, wasQuoted = true)
        }
        return when (clean.lowercase()) {
            "true", "yes" -> FrontmatterScalar.Bool(true)
            "false", "no" -> FrontmatterScalar.Bool(false)
            else -> if (numericRegex.matches(clean)) {
                clean.toDoubleOrNull()?.let { FrontmatterScalar.Num(it) } ?: FrontmatterScalar.Text(clean)
            } else {
                FrontmatterScalar.Text(clean)
            }
        }
    }

    private fun unquote(inner: String, quote: Char): String {
        if (quote == '\'') return inner.replace("''", "'")
        val sb = StringBuilder(inner.length)
        var i = 0
        while (i < inner.length) {
            if (inner[i] == '\\' && i + 1 < inner.length) {
                when (val next = inner[i + 1]) {
                    'n' -> sb.append('\n')
                    'r' -> sb.append('\r')
                    't' -> sb.append('\t')
                    '"' -> sb.append('"')
                    '\\' -> sb.append('\\')
                    else -> sb.append(next)
                }
                i += 2
            } else {
                sb.append(inner[i])
                i++
            }
        }
        return sb.toString()
    }

    fun scalar(fm: Map<String, FrontmatterValue>, vararg keys: String): String? {
        val value = firstValue(fm, keys.toList()) ?: return null
        return when (value) {
            is FrontmatterValue.Scalar -> value.scalar.asStringOrNull()
            is FrontmatterValue.ListValue -> value.items.firstOrNull()?.asStringOrNull()
        }
    }

    fun stringList(fm: Map<String, FrontmatterValue>, vararg keys: String): List<String> {
        val value = firstValue(fm, keys.toList()) ?: return emptyList()
        return when (value) {
            is FrontmatterValue.Scalar -> value.scalar.asStringOrNull()?.takeIf { it.isNotBlank() }?.let { listOf(it) } ?: emptyList()
            is FrontmatterValue.ListValue -> value.items.mapNotNull { it.asStringOrNull()?.takeIf { s -> s.isNotBlank() } }
        }
    }

    fun flag(fm: Map<String, FrontmatterValue>, vararg keys: String): Boolean {
        val value = firstValue(fm, keys.toList()) as? FrontmatterValue.Scalar ?: return false
        return when (val s = value.scalar) {
            is FrontmatterScalar.Bool -> s.value
            is FrontmatterScalar.Num -> s.value != 0.0
            is FrontmatterScalar.Text -> s.value.lowercase() in setOf("true", "yes", "1")
            FrontmatterScalar.NullVal -> false
        }
    }

    fun intValue(fm: Map<String, FrontmatterValue>, vararg keys: String): Int? {
        val value = firstValue(fm, keys.toList()) as? FrontmatterValue.Scalar ?: return null
        return when (val s = value.scalar) {
            is FrontmatterScalar.Num -> s.value.toInt()
            is FrontmatterScalar.Text -> s.value.toIntOrNull()
            else -> null
        }
    }

    fun relationships(fm: Map<String, FrontmatterValue>): LinkedHashMap<String, List<String>> {
        val out = LinkedHashMap<String, List<String>>()
        for ((k, v) in fm) {
            if (SystemMetadata.isReservedKey(k)) continue
            val refs = wikilinkValues(v)
            if (refs.isNotEmpty()) out[k] = refs
        }
        return out
    }

    fun customProperties(fm: Map<String, FrontmatterValue>): LinkedHashMap<String, PropertyValue> {
        val out = LinkedHashMap<String, PropertyValue>()
        for ((k, v) in fm) {
            if (SystemMetadata.isReservedKey(k) || wikilinkValues(v).isNotEmpty()) continue
            toPropertyValue(v)?.let { out[k] = it }
        }
        return out
    }

    private fun wikilinkValues(v: FrontmatterValue): List<String> = when (v) {
        is FrontmatterValue.Scalar -> {
            val s = v.scalar.asStringOrNull()
            if (s != null && s.contains("[[")) listOf(s) else emptyList()
        }
        is FrontmatterValue.ListValue -> v.items.mapNotNull { it.asStringOrNull() }.filter { it.contains("[[") }
    }

    private fun toPropertyValue(v: FrontmatterValue): PropertyValue? = when (v) {
        is FrontmatterValue.Scalar -> when (val s = v.scalar) {
            is FrontmatterScalar.Text -> PropertyValue.Text(s.value)
            is FrontmatterScalar.Num -> PropertyValue.NumberVal(s.value)
            is FrontmatterScalar.Bool -> PropertyValue.BoolVal(s.value)
            FrontmatterScalar.NullVal -> null
        }
        is FrontmatterValue.ListValue -> PropertyValue.ListVal(v.items.mapNotNull { it.asStringOrNull() })
    }

    fun firstValue(fm: Map<String, FrontmatterValue>, keys: List<String>): FrontmatterValue? {
        for (key in keys) {
            fm[key]?.let { return it }
            val canonical = SystemMetadata.canonicalKey(key)
            fm.entries.firstOrNull { SystemMetadata.canonicalKey(it.key) == canonical }?.let { return it.value }
        }
        return null
    }
}
