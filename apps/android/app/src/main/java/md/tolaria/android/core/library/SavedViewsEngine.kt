package md.tolaria.android.core.library

import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.model.FilterCondition
import md.tolaria.android.model.FilterGroup
import md.tolaria.android.model.FilterNode
import md.tolaria.android.model.FilterOp
import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Note
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.SavedView
import md.tolaria.android.model.SavedViewDefinition
import org.snakeyaml.engine.v2.api.Load
import org.snakeyaml.engine.v2.api.LoadSettings
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Desktop-compatible Saved Views YAML parser, serializer, filter evaluator (all 10 ops,
 * nested all/any, safe regex, relative/absolute dates) and sorter (L43, L44, L45, W32–W36).
 */
object SavedViewsEngine {
    private val viewFileRegex = Regex("^(?:views|\\.laputa/views)/[^/]+\\.ya?ml$")
    private val builtInSorts = setOf("modified", "created", "title", "status", "type")
    private val statusRank = mapOf("active" to 0, "in progress" to 0, "paused" to 1, "draft" to 1, "done" to 2, "finished" to 3)
    private val numberWords = mapOf(
        "a" to 1, "an" to 1, "one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5,
        "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10, "eleven" to 11, "twelve" to 12,
    )

    fun isViewFile(relativePath: String): Boolean = viewFileRegex.matches(relativePath)

    fun viewIdForFilename(filename: String): String {
        val stem = filename.substringBeforeLast('.')
        val slug = stem.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "view" }
        return "view-$slug"
    }

    fun createUniqueFilename(name: String, existingFilenames: Collection<String>): String {
        val existingLower = existingFilenames.map { it.lowercase() }.toSet()
        val base = name.trim().lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "view" }
        var candidate = "$base.yml"
        var index = 2
        while (candidate.lowercase() in existingLower) {
            candidate = "$base-$index.yml"
            index++
        }
        return candidate
    }

    fun parseViewFile(relativePath: String, content: String, fallbackIndex: Int = 0): SavedView? {
        if (!isViewFile(relativePath)) return null
        val filename = relativePath.substringAfterLast('/')
        val fallbackName = filename.substringBeforeLast('.').replace('-', ' ').trim()
            .split(' ').filter { it.isNotEmpty() }
            .joinToString(" ") { it.replaceFirstChar { c -> c.uppercase() } }
            .ifEmpty { "View ${fallbackIndex + 1}" }
        val def = parseViewYaml(content, fallbackName) ?: return null
        return SavedView(
            id = viewIdForFilename(filename),
            filename = filename,
            definition = def,
            relativePath = relativePath,
        )
    }

    @Suppress("UNCHECKED_CAST")
    fun parseViewYaml(content: String, fallbackName: String = "View"): SavedViewDefinition? {
        if (content.length > 65_536) return null
        val loaded = runCatching {
            val settings = LoadSettings.builder().setMaxAliasesForCollections(16).build()
            Load(settings).loadFromString(content)
        }.getOrNull() as? Map<String, Any?> ?: return null

        val name = (loaded["name"] as? String)?.trim()?.ifEmpty { null } ?: fallbackName
        val icon = (loaded["icon"] as? String)?.trim()?.ifEmpty { null }
        val color = (loaded["color"] as? String)?.trim()?.ifEmpty { null }
        val sort = (loaded["sort"] as? String)?.trim()?.ifEmpty { null } ?: "modified:desc"
        val order = (loaded["order"] as? Number)?.toInt()
        val listProps = (loaded["listPropertiesDisplay"] as? List<*>)
            ?.mapNotNull { it?.toString()?.trim()?.ifEmpty { null } }
            .orEmpty()
        val filtersMap = loaded["filters"] as? Map<String, Any?>
        val filters = parseFilterGroup(filtersMap)
        val kanban = KanbanEngine.parsePresentation(loaded["presentation"])

        return SavedViewDefinition(
            name = name,
            icon = icon,
            color = color,
            sort = sort,
            order = order,
            listPropertiesDisplay = listProps,
            filters = filters,
            kanban = kanban,
        )
    }

    @Suppress("UNCHECKED_CAST")
    private fun parseFilterGroup(raw: Map<String, Any?>?): FilterGroup {
        if (raw == null) return FilterGroup(matchAll = true, nodes = emptyList())
        val isAny = raw.containsKey("any") && !raw.containsKey("all")
        val rawNodes = (if (isAny) raw["any"] else raw["all"]) as? List<*> ?: emptyList<Any>()
        val nodes = rawNodes.mapNotNull { item ->
            val map = item as? Map<String, Any?> ?: return@mapNotNull null
            if (map.containsKey("all") || map.containsKey("any")) {
                parseFilterGroup(map)
            } else {
                val field = map["field"]?.toString()?.trim()?.ifEmpty { null } ?: return@mapNotNull null
                val op = FilterOp.fromWire(map["op"]?.toString())
                val regex = map["regex"] == true
                FilterCondition(field = field, op = op, value = map["value"], regex = regex)
            }
        }
        return FilterGroup(matchAll = !isAny, nodes = nodes)
    }

    fun serializeViewYaml(definition: SavedViewDefinition): String {
        val lines = mutableListOf(
            "name: ${yamlScalar(definition.name)}",
            "icon: ${yamlScalar(definition.icon)}",
            "color: ${yamlScalar(definition.color)}",
            "sort: ${yamlScalar(definition.sort)}",
        )
        definition.order?.let { lines.add("order: $it") }
        if (definition.listPropertiesDisplay.isNotEmpty()) {
            lines.add("listPropertiesDisplay:")
            definition.listPropertiesDisplay.forEach { lines.add("  - ${yamlScalar(it)}") }
        }
        definition.kanban?.let { kb ->
            lines.add("presentation:")
            lines.add("  type: \"kanban\"")
            lines.add("  groupBy: ${yamlScalar(kb.groupBy)}")
            if (kb.showEmptyColumns) lines.add("  showEmptyColumns: true")
            if (kb.columnOrder.isNotEmpty()) {
                lines.add("  columnOrder:")
                kb.columnOrder.forEach { lines.add("    - ${yamlScalar(it)}") }
            }
            if (kb.properties.isNotEmpty()) {
                lines.add("  properties:")
                kb.properties.forEach { lines.add("    - ${yamlScalar(it)}") }
            }
            if (kb.hiddenColumns.isNotEmpty()) {
                lines.add("  hiddenColumns:")
                kb.hiddenColumns.forEach { lines.add("    - ${yamlScalar(it)}") }
            }
            if (kb.collapsedColumns.isNotEmpty()) {
                lines.add("  collapsedColumns:")
                kb.collapsedColumns.forEach { lines.add("    - ${yamlScalar(it)}") }
            }
        }
        lines.add("filters:")
        serializeGroup(definition.filters, indent = 2, out = lines)
        return lines.joinToString("\n") + "\n"
    }

    private fun serializeGroup(group: FilterGroup, indent: Int, out: MutableList<String>) {
        val pad = " ".repeat(indent)
        out.add("$pad${if (group.matchAll) "all" else "any"}:")
        for (node in group.nodes) {
            when (node) {
                is FilterGroup -> {
                    val childPad = " ".repeat(indent + 2)
                    out.add("$childPad- ${if (node.matchAll) "all" else "any"}:")
                    for (sub in node.nodes) {
                        serializeNode(sub, indent + 6, out)
                    }
                }
                is FilterCondition -> serializeCondition(node, indent + 2, out)
            }
        }
    }

    private fun serializeNode(node: FilterNode, indent: Int, out: MutableList<String>) {
        when (node) {
            is FilterGroup -> {
                val pad = " ".repeat(indent)
                out.add("$pad- ${if (node.matchAll) "all" else "any"}:")
                node.nodes.forEach { serializeNode(it, indent + 4, out) }
            }
            is FilterCondition -> serializeCondition(node, indent, out)
        }
    }

    private fun serializeCondition(cond: FilterCondition, indent: Int, out: MutableList<String>) {
        val pad = " ".repeat(indent)
        val inner = " ".repeat(indent + 2)
        out.add("$pad- field: ${yamlScalar(cond.field)}")
        out.add("${inner}op: ${yamlScalar(cond.op.wireName)}")
        if (cond.regex) out.add("${inner}regex: true")
        val v = cond.value
        if (v != null) {
            if (v is List<*>) {
                out.add("${inner}value:")
                v.forEach { out.add("${inner}  - ${yamlScalar(it)}") }
            } else {
                out.add("${inner}value: ${yamlScalar(v)}")
            }
        }
    }

    private fun yamlScalar(value: Any?): String = when (value) {
        null -> "null"
        is Number, is Boolean -> value.toString()
        else -> {
            val s = value.toString()
            val escaped = s.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n")
            "\"$escaped\""
        }
    }

    fun orderedViews(views: List<SavedView>): List<SavedView> =
        views.sortedWith(
            compareBy<SavedView>({ it.definition.order == null }, { it.definition.order ?: Int.MAX_VALUE }, { it.filename }),
        )

    fun nextOrder(views: List<SavedView>): Int =
        (views.mapNotNull { it.definition.order }.maxOrNull() ?: -1) + 1

    fun moveView(views: List<SavedView>, viewId: String, direction: MoveDirection): List<SavedView>? {
        val ordered = orderedViews(views).toMutableList()
        val index = ordered.indexOfFirst { it.id == viewId || it.filename == viewId }
        if (index == -1) return null
        val target = if (direction == MoveDirection.UP) index - 1 else index + 1
        if (target !in ordered.indices) return null
        val moved = ordered.removeAt(index)
        ordered.add(target, moved)
        return ordered.mapIndexed { i, v -> v.copy(definition = v.definition.copy(order = i)) }
    }

    fun evaluate(view: SavedView, notes: List<Note>, now: LocalDate = LocalDate.now()): List<Note> {
        val matching = notes.filter { note ->
            !note.archived && note.isMarkdown && evaluateGroup(view.definition.filters, note, now)
        }
        return sortNotes(matching, view.definition.sort)
    }

    fun evaluateGroup(group: FilterGroup, note: Note, now: LocalDate = LocalDate.now()): Boolean {
        if (group.nodes.isEmpty()) return true
        return if (group.matchAll) {
            group.nodes.all { evaluateNode(it, note, now) }
        } else {
            group.nodes.any { evaluateNode(it, note, now) }
        }
    }

    private fun evaluateNode(node: FilterNode, note: Note, now: LocalDate): Boolean = when (node) {
        is FilterGroup -> evaluateGroup(node, note, now)
        is FilterCondition -> evaluateCondition(node, note, now)
    }

    private sealed interface ResolvedField {
        data class Scalar(val value: Any?) : ResolvedField
        data class ArrayVal(val values: List<String>, val isRelationship: Boolean) : ResolvedField
    }

    private fun resolveField(note: Note, field: String): ResolvedField {
        val lower = field.trim().lowercase()
        when (lower) {
            "type", "isa", "is_a" -> return ResolvedField.Scalar(note.type)
            "status" -> return ResolvedField.Scalar(note.status.ifEmpty { null })
            "title" -> return ResolvedField.Scalar(note.title)
            "filename" -> return ResolvedField.Scalar(note.filename)
            "archived" -> return ResolvedField.Scalar(note.archived)
            "favorite" -> return ResolvedField.Scalar(note.favorite)
            "body" -> return ResolvedField.Scalar(note.snippet)
            "tags" -> return ResolvedField.ArrayVal(note.tags, isRelationship = false)
            "modified" -> return ResolvedField.Scalar(note.modifiedAt)
            "created" -> return ResolvedField.Scalar(note.createdAt)
        }
        val normField = SystemMetadata.normalizeKey(field)
        note.relationships.firstOrNull {
            SystemMetadata.normalizeKey(it.key) == normField || SystemMetadata.normalizeKey(it.label) == normField
        }?.let { rel ->
            return ResolvedField.ArrayVal(
                rel.values.flatMap { listOfNotNull(it.ref, it.title) }.distinct(),
                isRelationship = true,
            )
        }
        note.properties.firstOrNull { it.key.equals(field, ignoreCase = true) }?.let { prop ->
            return when (val v = prop.value) {
                is PropertyValue.ListVal -> ResolvedField.ArrayVal(v.values, isRelationship = false)
                is PropertyValue.Text -> ResolvedField.Scalar(v.value)
                is PropertyValue.NumberVal -> ResolvedField.Scalar(v.value)
                is PropertyValue.BoolVal -> ResolvedField.Scalar(v.value)
            }
        }
        return ResolvedField.Scalar(null)
    }

    fun isSafeUserRegex(pattern: String): Boolean {
        if (pattern.isEmpty() || pattern.length > 200) return false
        // Reject classic catastrophic backtracking nested quantifiers like (a+)+, (.*)*, (.+){2,}
        if (Regex("\\([^)]*[+*][^)]*\\)[+*?]").containsMatchIn(pattern)) return false
        if (Regex("\\([^)]*[+*][^)]*\\)\\{").containsMatchIn(pattern)) return false
        return runCatching { Regex(pattern, RegexOption.IGNORE_CASE) }.isSuccess
    }

    private fun evaluateCondition(cond: FilterCondition, note: Note, now: LocalDate): Boolean {
        val resolved = resolveField(note, cond.field)
        if (cond.op == FilterOp.IS_EMPTY) return isEmptyField(resolved)
        if (cond.op == FilterOp.IS_NOT_EMPTY) return !isEmptyField(resolved)

        val condText = cond.value?.toString().orEmpty()
        val compiledRegex = if (cond.regex && cond.op in setOf(FilterOp.EQUALS, FilterOp.NOT_EQUALS, FilterOp.CONTAINS, FilterOp.NOT_CONTAINS)) {
            if (!isSafeUserRegex(condText)) return false
            Regex(condText, RegexOption.IGNORE_CASE)
        } else null

        if (resolved is ResolvedField.ArrayVal) {
            return evaluateArrayCondition(cond, resolved.values, condText, compiledRegex)
        }
        val scalar = (resolved as ResolvedField.Scalar).value
        if (cond.op == FilterOp.BEFORE || cond.op == FilterOp.AFTER) {
            val leftTs = fieldTimestampMs(scalar, now) ?: return false
            val targetTs = parseDateFilterMs(condText, now) ?: return false
            return if (cond.op == FilterOp.BEFORE) leftTs < targetTs else leftTs > targetTs
        }
        if (compiledRegex == null && (cond.op == FilterOp.EQUALS || cond.op == FilterOp.NOT_EQUALS)) {
            val leftTs = fieldTimestampMs(scalar, now)
            val targetTs = parseDateFilterMs(condText, now)
            if (leftTs != null && targetTs != null) {
                val zone = ZoneId.systemDefault()
                val sameDay = Instant.ofEpochMilli(leftTs).atZone(zone).toLocalDate() ==
                    Instant.ofEpochMilli(targetTs).atZone(zone).toLocalDate()
                return if (cond.op == FilterOp.EQUALS) sameDay else !sameDay
            }
        }
        val rawStr = scalar?.toString().orEmpty()
        if (compiledRegex != null) {
            val matched = compiledRegex.containsMatchIn(rawStr)
            return when (cond.op) {
                FilterOp.EQUALS, FilterOp.CONTAINS -> matched
                FilterOp.NOT_EQUALS, FilterOp.NOT_CONTAINS -> !matched
                else -> false
            }
        }
        val leftLower = rawStr.lowercase()
        val rightLower = condText.lowercase()
        return when (cond.op) {
            FilterOp.EQUALS -> leftLower == rightLower
            FilterOp.NOT_EQUALS -> leftLower != rightLower
            FilterOp.CONTAINS -> leftLower.contains(rightLower)
            FilterOp.NOT_CONTAINS -> !leftLower.contains(rightLower)
            FilterOp.ANY_OF -> listConditionValues(cond.value).any { it.equals(rawStr, ignoreCase = true) }
            FilterOp.NONE_OF -> listConditionValues(cond.value).none { it.equals(rawStr, ignoreCase = true) }
            else -> false
        }
    }

    private fun evaluateArrayCondition(
        cond: FilterCondition,
        values: List<String>,
        condText: String,
        regex: Regex?,
    ): Boolean {
        val cleaned = values.map { raw ->
            WikilinkResolver.parseSingle(raw)?.display ?: raw.removePrefix("[[").removeSuffix("]]")
        }
        val targets = values + cleaned
        if (regex != null) {
            val matched = targets.any { regex.containsMatchIn(it) }
            return if (cond.op == FilterOp.EQUALS || cond.op == FilterOp.CONTAINS) matched else !matched
        }
        val needle = condText.lowercase()
        return when (cond.op) {
            FilterOp.EQUALS -> targets.any { it.lowercase() == needle }
            FilterOp.NOT_EQUALS -> targets.none { it.lowercase() == needle }
            FilterOp.CONTAINS -> targets.any { it.lowercase().contains(needle) }
            FilterOp.NOT_CONTAINS -> targets.none { it.lowercase().contains(needle) }
            FilterOp.ANY_OF -> {
                val wanted = listConditionValues(cond.value).map { it.lowercase() }.toSet()
                targets.any { it.lowercase() in wanted }
            }
            FilterOp.NONE_OF -> {
                val wanted = listConditionValues(cond.value).map { it.lowercase() }.toSet()
                targets.none { it.lowercase() in wanted }
            }
            else -> false
        }
    }

    private fun listConditionValues(value: Any?): List<String> = when (value) {
        is List<*> -> value.mapNotNull { it?.toString()?.trim()?.ifEmpty { null } }
        is String -> value.split(',').map { it.trim() }.filter { it.isNotEmpty() }
        null -> emptyList()
        else -> listOf(value.toString())
    }

    private fun isEmptyField(field: ResolvedField): Boolean = when (field) {
        is ResolvedField.ArrayVal -> field.values.isEmpty()
        is ResolvedField.Scalar -> field.value == null || field.value == "" || field.value == false
    }

    fun parseDateFilterMs(raw: String, referenceDate: LocalDate = LocalDate.now()): Long? {
        val trimmed = raw.trim().lowercase()
        if (trimmed.isEmpty()) return null
        val zone = ZoneId.systemDefault()
        val relative: LocalDate? = when (trimmed) {
            "today" -> referenceDate
            "yesterday" -> referenceDate.minusDays(1)
            "tomorrow" -> referenceDate.plusDays(1)
            else -> parseRelativeDate(trimmed, referenceDate)
        }
        if (relative != null) return relative.atStartOfDay(zone).toInstant().toEpochMilli()

        val isoPrefix = Regex("^(\\d{4})-(\\d{2})-(\\d{2})").find(raw.trim())
        if (isoPrefix != null) {
            return runCatching {
                LocalDate.parse(isoPrefix.value, DateTimeFormatter.ISO_LOCAL_DATE)
                    .atStartOfDay(zone).toInstant().toEpochMilli()
            }.getOrNull()
        }
        return runCatching { Instant.parse(raw.trim()).toEpochMilli() }.getOrNull()
    }

    private fun parseRelativeDate(normalized: String, base: LocalDate): LocalDate? {
        val tokens = normalized.split(Regex("\\s+"))
        if (tokens.size != 3) return null
        val future: Boolean
        val amountToken: String
        val unitToken: String
        when {
            tokens[0] == "in" -> { future = true; amountToken = tokens[1]; unitToken = tokens[2] }
            tokens[2] == "ago" -> { future = false; amountToken = tokens[0]; unitToken = tokens[1] }
            else -> return null
        }
        val amount = amountToken.toLongOrNull() ?: numberWords[amountToken]?.toLong() ?: return null
        return when (unitToken.removeSuffix("s")) {
            "day" -> if (future) base.plusDays(amount) else base.minusDays(amount)
            "week" -> if (future) base.plusWeeks(amount) else base.minusWeeks(amount)
            "month" -> if (future) base.plusMonths(amount) else base.minusMonths(amount)
            "year" -> if (future) base.plusYears(amount) else base.minusYears(amount)
            else -> null
        }
    }

    private fun fieldTimestampMs(value: Any?, now: LocalDate): Long? = when (value) {
        is Long -> if (value < 10_000_000_000L) value * 1000L else value
        is Number -> {
            val l = value.toLong()
            if (l < 10_000_000_000L) l * 1000L else l
        }
        is String -> parseDateFilterMs(value, now)
        else -> null
    }

    data class SortSpec(val field: String, val isProperty: Boolean, val ascending: Boolean)

    fun parseSortSpec(raw: String?): SortSpec? {
        if (raw.isNullOrBlank()) return null
        val trimmed = raw.trim()
        val lastColon = trimmed.lastIndexOf(':')
        val directionStr = if (lastColon > 0) trimmed.substring(lastColon + 1).lowercase() else null
        val hasDir = directionStr == "asc" || directionStr == "desc"
        val optionPart = if (hasDir) trimmed.substring(0, lastColon) else trimmed
        val ascending = when (directionStr) {
            "asc" -> true
            "desc" -> false
            else -> optionPart.lowercase() !in setOf("modified", "created")
        }
        if (optionPart.startsWith("property:")) {
            val prop = optionPart.removePrefix("property:").trim()
            if (prop.isEmpty()) return null
            return SortSpec(prop, isProperty = true, ascending = ascending)
        }
        val lower = optionPart.lowercase()
        return if (lower in builtInSorts) {
            SortSpec(lower, isProperty = false, ascending = ascending)
        } else {
            SortSpec(optionPart, isProperty = true, ascending = ascending)
        }
    }

    fun sortNotes(notes: List<Note>, sortRaw: String?): List<Note> {
        val spec = parseSortSpec(sortRaw) ?: return notes
        return notes.sortedWith { left, right ->
            if (!spec.isProperty && spec.field == "status") {
                val lr = statusRank[left.status.trim().lowercase()] ?: 999
                val rr = statusRank[right.status.trim().lowercase()] ?: 999
                if (lr != rr) {
                    val cmp = lr.compareTo(rr)
                    return@sortedWith if (spec.ascending) cmp else -cmp
                }
                return@sortedWith (right.modifiedAt ?: 0L).compareTo(left.modifiedAt ?: 0L)
            }
            val lv = extractSortValue(left, spec)
            val rv = extractSortValue(right, spec)
            if (lv == null && rv == null) return@sortedWith 0
            if (lv == null) return@sortedWith 1
            if (rv == null) return@sortedWith -1
            val cmp = compareValues(lv, rv)
            if (spec.ascending) cmp else -cmp
        }
    }

    private fun extractSortValue(note: Note, spec: SortSpec): Any? {
        if (spec.isProperty) {
            val prop = note.properties.firstOrNull { it.key.equals(spec.field, ignoreCase = true) }?.value ?: return null
            return when (prop) {
                is PropertyValue.NumberVal -> prop.value
                is PropertyValue.BoolVal -> prop.value
                is PropertyValue.ListVal -> prop.values.joinToString(", ")
                is PropertyValue.Text -> prop.value
            }
        }
        return when (spec.field) {
            "modified" -> note.modifiedAt ?: note.createdAt ?: 0L
            "created" -> note.createdAt ?: note.modifiedAt ?: 0L
            "title" -> note.title
            "type" -> note.type
            else -> null
        }
    }

    private fun compareValues(left: Any, right: Any): Int {
        if (left is Number && right is Number) return left.toDouble().compareTo(right.toDouble())
        if (left is Boolean && right is Boolean) return left.compareTo(right)
        val ls = left.toString()
        val rs = right.toString()
        val ld = parseDateFilterMs(ls)
        val rd = parseDateFilterMs(rs)
        if (ld != null && rd != null) return ld.compareTo(rd)
        return ls.compareTo(rs, ignoreCase = true)
    }
}
