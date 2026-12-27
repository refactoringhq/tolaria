package md.tolaria.android.core.markdown

import md.tolaria.android.model.PropertyValue

object FrontmatterWriter {
    private val keepsExistingKey = setOf("status", "tags")
    private val numericRegex = Regex("^-?\\d+(?:\\.\\d+)?$")

    fun writeValue(
        frontmatter: Map<String, FrontmatterValue>,
        key: String,
        value: FrontmatterValue?,
    ): LinkedHashMap<String, FrontmatterValue> {
        val canonicalKey = SystemMetadata.canonicalWriteKey(key)
        val isAlias = SystemMetadata.isWriteAlias(key)
        val writeKey = when {
            canonicalKey in keepsExistingKey ->
                frontmatter.keys.firstOrNull { SystemMetadata.canonicalWriteKey(it) == canonicalKey } ?: canonicalKey
            isAlias -> canonicalKey
            else -> key
        }
        val next = LinkedHashMap<String, FrontmatterValue>()
        var replaced = false
        for ((existingKey, existingValue) in frontmatter) {
            if (existingKey != writeKey && SystemMetadata.canonicalWriteKey(existingKey) == canonicalKey) {
                continue
            }
            if (existingKey == writeKey) {
                if (!shouldRemove(value)) {
                    next[writeKey] = value!!
                }
                replaced = true
            } else {
                next[existingKey] = existingValue
            }
        }
        if (!replaced && !shouldRemove(value)) {
            next[writeKey] = value!!
        }
        return next
    }

    fun writeContentValue(content: String, key: String, value: FrontmatterValue?): String {
        val parsed = FrontmatterParser.parse(content)
        val updated = writeValue(parsed.frontmatter, key, value)
        return serialize(updated, parsed.body, parsed.lineEnding)
    }

    fun writePropertyValue(content: String, key: String, value: PropertyValue?): String =
        writeContentValue(content, key, value?.let(::fromPropertyValue))

    fun fromPropertyValue(value: PropertyValue): FrontmatterValue = when (value) {
        is PropertyValue.Text -> FrontmatterValue.Scalar(FrontmatterScalar.Text(value.value))
        is PropertyValue.NumberVal -> FrontmatterValue.Scalar(FrontmatterScalar.Num(value.value))
        is PropertyValue.BoolVal -> FrontmatterValue.Scalar(FrontmatterScalar.Bool(value.value))
        is PropertyValue.ListVal -> FrontmatterValue.ListValue(value.values.map { FrontmatterScalar.Text(it) })
    }

    fun scalarText(value: String): FrontmatterValue = FrontmatterValue.Scalar(FrontmatterScalar.Text(value))
    fun scalarBool(value: Boolean): FrontmatterValue = FrontmatterValue.Scalar(FrontmatterScalar.Bool(value))
    fun scalarNum(value: Double): FrontmatterValue = FrontmatterValue.Scalar(FrontmatterScalar.Num(value))
    fun listText(values: List<String>): FrontmatterValue =
        FrontmatterValue.ListValue(values.map { FrontmatterScalar.Text(it) })

    /**
     * Preserves raw YAML verbatim when only body changes (R02).
     */
    fun replaceBodyPreservingRawFrontmatter(originalContent: String, newBody: String): String {
        val parsed = FrontmatterParser.parse(originalContent)
        if (!parsed.hasFrontmatter || parsed.rawFrontmatter == null) return newBody
        val eol = parsed.lineEnding
        return "---$eol${parsed.rawFrontmatter}$eol---$eol$newBody"
    }

    fun initializeFrontmatter(content: String, typeName: String = "Note"): String {
        val parsed = FrontmatterParser.parse(content)
        if (parsed.hasFrontmatter && !parsed.malformed) return content
        val fm = LinkedHashMap<String, FrontmatterValue>()
        fm["type"] = scalarText(typeName)
        return serialize(fm, parsed.body, parsed.lineEnding)
    }

    fun repairMalformedFrontmatter(content: String): String {
        val parsed = FrontmatterParser.parse(content)
        if (!parsed.malformed) return content
        val recovered = LinkedHashMap(parsed.frontmatter)
        if (!recovered.keys.any { SystemMetadata.canonicalKey(it) == "type" }) {
            recovered["type"] = scalarText("Note")
        }
        return serialize(recovered, parsed.body, parsed.lineEnding)
    }

    fun serialize(
        frontmatter: Map<String, FrontmatterValue>,
        body: String,
        lineEnding: String = "\n",
    ): String {
        val entries = frontmatter.entries.filterNot { shouldRemove(it.value) }
        if (entries.isEmpty()) return body
        val header = entries.joinToString(lineEnding) { (key, value) -> serializeEntry(key, value, lineEnding) }
        return "---$lineEnding$header$lineEnding---$lineEnding$body"
    }

    private fun shouldRemove(value: FrontmatterValue?): Boolean = when (value) {
        null -> true
        is FrontmatterValue.Scalar -> value.scalar is FrontmatterScalar.NullVal
        is FrontmatterValue.ListValue -> value.items.isEmpty()
    }

    private fun serializeEntry(key: String, value: FrontmatterValue, eol: String): String {
        val serializedKey = serializeKey(key)
        return when (value) {
            is FrontmatterValue.Scalar -> "$serializedKey: ${serializeScalar(value.scalar, eol)}"
            is FrontmatterValue.ListValue ->
                "$serializedKey:$eol" + value.items.joinToString(eol) { "  - ${serializeScalar(it, eol)}" }
        }
    }

    fun serializeKey(key: String): String {
        val needsQuotes = key.isEmpty() || Regex("[^A-Za-z0-9_ -]").containsMatchIn(key)
        return if (needsQuotes) quoteString(key) else key
    }

    fun serializeScalar(scalar: FrontmatterScalar, eol: String = "\n"): String = when (scalar) {
        is FrontmatterScalar.Bool -> scalar.value.toString()
        is FrontmatterScalar.Num ->
            if (scalar.value == scalar.value.toLong().toDouble()) scalar.value.toLong().toString()
            else scalar.value.toString()
        FrontmatterScalar.NullVal -> "null"
        is FrontmatterScalar.Text -> {
            val text = scalar.value
            when {
                text.contains('\n') -> serializeBlockScalar(text, eol)
                scalar.wasQuoted || shouldQuoteScalar(text) -> quoteString(text)
                else -> text
            }
        }
    }

    private fun serializeBlockScalar(value: String, eol: String): String {
        val lines = value.replace("\r\n", "\n").split('\n').let {
            if (it.lastOrNull() == "") it.dropLast(1) else it
        }
        return "|$eol" + lines.joinToString(eol) { if (it.isEmpty()) "" else "  $it" }
    }

    private fun shouldQuoteScalar(value: String): Boolean =
        value.isEmpty() ||
            Regex("[:#\\n\\r]").containsMatchIn(value) ||
            Regex("^[\\s\\[{]").containsMatchIn(value) ||
            value.last().isWhitespace() ||
            value.equals("true", ignoreCase = true) ||
            value.equals("false", ignoreCase = true) ||
            value.equals("null", ignoreCase = true) ||
            numericRegex.matches(value)

    private fun quoteString(value: String): String {
        val escaped = buildString(value.length + 2) {
            append('"')
            for (ch in value) {
                when (ch) {
                    '\\' -> append("\\\\")
                    '"' -> append("\\\"")
                    '\n' -> append("\\n")
                    '\r' -> append("\\r")
                    '\t' -> append("\\t")
                    else -> append(ch)
                }
            }
            append('"')
        }
        return escaped
    }
}
