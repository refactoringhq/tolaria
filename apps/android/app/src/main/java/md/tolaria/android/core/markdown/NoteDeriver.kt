package md.tolaria.android.core.markdown

import md.tolaria.android.model.FileKind
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteProperty
import md.tolaria.android.model.NoteRelationship
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.RelationshipKind
import md.tolaria.android.model.RelationshipValue
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition

/**
 * Derives structured Note metadata, snippet, relationships, outgoing links, and TypeDefinition
 * from raw Markdown content while keeping last-good metadata safe across temporarily invalid YAML (W03).
 */
object NoteDeriver {
    private val h1Regex = Regex("^#\\s+(.+?)\\s*#*\\s*$")
    private val markdownImageRegex = Regex("!\\[[^\\]]*\\]\\((<?)([^)>\\s]+)(>?)[^)]*\\)")
    private val textExtensions = setOf("txt", "json", "yml", "yaml", "csv", "xml", "html", "htm", "css", "js", "ts", "kt", "swift", "rs", "py", "sh", "toml", "ini", "log")
    private val markdownExtensions = setOf("md", "markdown")

    fun classifyFileKind(relativePath: String): FileKind {
        val ext = relativePath.substringAfterLast('.', "").lowercase()
        return when {
            ext in markdownExtensions -> FileKind.MARKDOWN
            ext in textExtensions -> FileKind.TEXT
            else -> FileKind.BINARY
        }
    }

    fun deriveMarkdownNote(
        relativePath: String,
        rawContent: String,
        workspaceLabel: String,
        workspaceAlias: String?,
        modifiedAt: Long?,
        createdAt: Long? = modifiedAt,
        typeDefinitions: Map<String, TypeDefinition> = emptyMap(),
        previousNote: Note? = null,
    ): Note {
        val parsed = FrontmatterParser.parse(rawContent)
        val fm = parsed.frontmatter

        if (parsed.malformed && previousNote != null) {
            return previousNote.copy(
                rawContent = rawContent,
                frontmatterMalformed = true,
                modifiedAt = modifiedAt ?: previousNote.modifiedAt,
                snippet = extractSnippet(parsed.body),
            )
        }

        val fmTitle = FrontmatterParser.scalar(fm, "title")?.trim()?.ifEmpty { null }
        val h1Title = extractFirstH1(parsed.body)
        val fallbackTitle = relativePath.substringAfterLast('/').removeSuffix(".md").replace('-', ' ').trim().ifEmpty { "Untitled" }
        val title = h1Title ?: fmTitle ?: fallbackTitle

        val typeName = FrontmatterParser.scalar(fm, "type", "is_a", "is a")?.trim()?.ifEmpty { null } ?: "Note"
        val typeDef = findTypeDef(typeDefinitions, typeName)
        val typeTone = typeDef?.tone ?: typeDef?.color?.let { Tone.fromString(it) } ?: defaultToneForType(typeName)

        val status = FrontmatterParser.scalar(fm, "status")?.trim().orEmpty()
        val tags = FrontmatterParser.stringList(fm, "tags")
        val aliases = FrontmatterParser.stringList(fm, "aliases")
        val favorite = FrontmatterParser.flag(fm, "_favorite", "favorite")
        val favoriteIndex = FrontmatterParser.intValue(fm, "_favorite_index", "favorite_index", "favorite index")
        val archived = FrontmatterParser.flag(fm, "_archived", "archived")
        val organized = FrontmatterParser.flag(fm, "_organized")
        val icon = FrontmatterParser.scalar(fm, "_icon", "icon")?.trim()?.ifEmpty { null }
        val widthRaw = FrontmatterParser.scalar(fm, "_width", "width")?.trim()?.lowercase()
        val noteWidth = when (widthRaw) {
            "wide" -> NoteWidth.WIDE
            "normal" -> NoteWidth.NORMAL
            else -> null
        }
        val displayHint = FrontmatterParser.scalar(fm, "_display", "_format")?.trim()?.lowercase()
        val isSpreadsheet = displayHint == "sheet" || displayHint == "csv" || displayHint == "spreadsheet"

        val customProps = FrontmatterParser.customProperties(fm).map { (k, v) ->
            NoteProperty(key = k, label = SystemMetadata.humanizeKey(k), value = v)
        }
        val rawRels = FrontmatterParser.relationships(fm)
        val relationships = rawRels.map { (k, refs) ->
            val norm = SystemMetadata.normalizeKey(k)
            val kind = when (norm) {
                "belongs_to" -> RelationshipKind.BELONGS_TO
                "related_to" -> RelationshipKind.RELATED_TO
                "has" -> RelationshipKind.HAS
                else -> RelationshipKind.CUSTOM
            }
            val label = when (kind) {
                RelationshipKind.BELONGS_TO -> "Belongs to"
                RelationshipKind.RELATED_TO -> "Related to"
                RelationshipKind.HAS -> "Has"
                RelationshipKind.CUSTOM -> SystemMetadata.humanizeKey(k)
            }
            val values = refs.mapNotNull { ref ->
                val parsedLink = WikilinkResolver.parseSingle(ref)
                val target = parsedLink?.target ?: ref.removePrefix("[[").removeSuffix("]]").trim()
                val display = parsedLink?.display ?: target
                if (target.isEmpty()) null
                else RelationshipValue(ref = WikilinkResolver.formatQuotedRef(target), title = display)
            }
            NoteRelationship(kind = kind, key = k, label = label, values = values)
        }

        val outgoingLinks = WikilinkResolver.extractBodyTargets(parsed.body)
        val totalLinks = outgoingLinks.size + relationships.sumOf { it.values.size }
        val thumbnailPath = extractFirstImagePath(parsed.body)
        val fmModifiedMs = parseFrontmatterTimestamp(FrontmatterParser.scalar(fm, "modified", "updated", "date"))
        val fmCreatedMs = parseFrontmatterTimestamp(FrontmatterParser.scalar(fm, "created", "date"))
        val resolvedModifiedAt = fmModifiedMs ?: modifiedAt
        val resolvedCreatedAt = fmCreatedMs ?: createdAt ?: resolvedModifiedAt

        return Note(
            id = relativePath,
            path = relativePath,
            title = title,
            type = typeName,
            typeTone = typeTone,
            status = status,
            snippet = extractSnippet(parsed.body),
            tags = tags,
            aliases = aliases,
            favorite = favorite,
            favoriteIndex = favoriteIndex,
            archived = archived,
            organized = organized,
            icon = icon,
            noteWidth = noteWidth,
            fileKind = FileKind.MARKDOWN,
            isSpreadsheet = isSpreadsheet,
            frontmatterMalformed = parsed.malformed,
            hasFrontmatter = parsed.hasFrontmatter,
            properties = customProps,
            relationships = relationships,
            outgoingLinks = outgoingLinks,
            links = totalLinks,
            createdAt = resolvedCreatedAt,
            modifiedAt = resolvedModifiedAt,
            workspace = workspaceLabel,
            workspaceAlias = workspaceAlias,
            rawContent = rawContent,
            thumbnailPath = thumbnailPath,
        )
    }

    fun deriveTypeDefinition(relativePath: String, rawContent: String): TypeDefinition? {
        val parsed = FrontmatterParser.parse(rawContent)
        val fm = parsed.frontmatter
        val typeField = FrontmatterParser.scalar(fm, "type", "is_a", "is a")?.trim()
        if (!typeField.equals("Type", ignoreCase = true)) return null

        val h1 = extractFirstH1(parsed.body)
        val fmTitle = FrontmatterParser.scalar(fm, "title")?.trim()?.ifEmpty { null }
        val stem = relativePath.substringAfterLast('/').removeSuffix(".md")
            .replace('-', ' ').split(' ').filter { it.isNotEmpty() }
            .joinToString(" ") { it.replaceFirstChar { c -> c.uppercase() } }
        val name = h1 ?: fmTitle ?: stem.ifEmpty { "Type" }

        val label = FrontmatterParser.scalar(fm, "_sidebar_label", "sidebar_label", "sidebar label")?.trim()?.ifEmpty { null }
        val icon = FrontmatterParser.scalar(fm, "_icon", "icon")?.trim()?.ifEmpty { null }
        val color = FrontmatterParser.scalar(fm, "_color", "color")?.trim()?.ifEmpty { null }
        val order = FrontmatterParser.intValue(fm, "_order", "order")
        val sort = FrontmatterParser.scalar(fm, "_sort", "sort")?.trim()?.ifEmpty { null }
        val view = FrontmatterParser.scalar(fm, "view")?.trim()?.ifEmpty { null }
        val visibleVal = FrontmatterParser.firstValue(fm, listOf("visible"))
        val visible = when (visibleVal) {
            is FrontmatterValue.Scalar -> (visibleVal.scalar as? FrontmatterScalar.Bool)?.value ?: true
            else -> true
        }
        val template = FrontmatterParser.scalar(fm, "template")
        val listProps = FrontmatterParser.stringList(fm, "_list_properties_display")

        return TypeDefinition(
            name = name,
            path = relativePath,
            label = label,
            icon = icon,
            color = color,
            tone = color?.let { Tone.fromString(it) } ?: defaultToneForType(name),
            order = order,
            sort = sort,
            view = view,
            visible = visible,
            template = template,
            listPropertiesDisplay = listProps,
            properties = FrontmatterParser.customProperties(fm),
            relationships = FrontmatterParser.relationships(fm),
            rawContent = rawContent,
        )
    }

    fun resolveRelationshipTargets(notes: List<Note>): List<Note> = notes.map { note ->
        if (note.relationships.isEmpty()) note
        else note.copy(
            relationships = note.relationships.map { rel ->
                rel.copy(
                    values = rel.values.map { rv ->
                        val target = rv.ref?.let { WikilinkResolver.parseSingle(it)?.target } ?: rv.title
                        val resolved = WikilinkResolver.resolveNote(notes, target)
                        if (resolved != null) {
                            rv.copy(
                                id = resolved.id,
                                title = resolved.title,
                                type = resolved.type,
                                typeTone = resolved.typeTone,
                            )
                        } else {
                            rv
                        }
                    },
                )
            },
        )
    }

    fun extractFirstH1(body: String): String? {
        for (line in body.lines()) {
            val trimmed = line.trim()
            if (trimmed.isEmpty()) continue
            val match = h1Regex.matchEntire(trimmed) ?: return null
            return stripInlineMarkdown(match.groupValues[1]).ifBlank { null }
        }
        return null
    }

    fun extractSnippet(body: String, maxChars: Int = 180): String {
        val lines = body.lines()
        val parts = mutableListOf<String>()
        var skippedH1 = false
        var inFence = false
        for (line in lines) {
            val trimmed = line.trim()
            if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
                inFence = !inFence
                continue
            }
            if (inFence || trimmed.isEmpty()) continue
            if (!skippedH1 && h1Regex.matches(trimmed)) {
                skippedH1 = true
                continue
            }
            if (trimmed.startsWith("![")) continue
            val cleaned = stripInlineMarkdown(
                trimmed.removePrefix("- [x] ").removePrefix("- [X] ").removePrefix("- [ ] ")
                    .replace(Regex("^#{1,6}\\s+"), "")
                    .replace(Regex("^>\\s*"), "")
                    .replace(Regex("^[-*+]\\s+"), "")
                    .replace(Regex("^\\d+[.)]\\s+"), ""),
            )
            if (cleaned.isNotEmpty()) {
                parts.add(cleaned)
                if (parts.sumOf { it.length } >= maxChars) break
            }
        }
        return parts.joinToString(" ").take(maxChars).trim()
    }

    fun stripInlineMarkdown(text: String): String = text
        .replace(Regex("\\[([^\\]]+)\\]\\([^)]+\\)"), "$1")
        .replace(Regex("\\[\\[[^|\\]]+\\|([^\\]]+)\\]\\]"), "$1")
        .replace(Regex("\\[\\[([^\\]]+)\\]\\]"), "$1")
        .replace(Regex("[*_`~=]"), "")
        .replace(Regex("\\s+"), " ")
        .trim()

    private fun extractFirstImagePath(body: String): String? {
        val match = markdownImageRegex.find(body) ?: return null
        val path = match.groupValues[2].trim()
        return if (path.startsWith("http://") || path.startsWith("https://")) null else path
    }

    private fun parseFrontmatterTimestamp(raw: String?): Long? {
        val trimmed = raw?.trim()?.ifEmpty { null } ?: return null
        return runCatching { java.time.Instant.parse(trimmed).toEpochMilli() }.getOrNull()
            ?: runCatching { java.time.OffsetDateTime.parse(trimmed).toInstant().toEpochMilli() }.getOrNull()
            ?: runCatching {
                java.time.LocalDate.parse(trimmed.take(10), java.time.format.DateTimeFormatter.ISO_LOCAL_DATE)
                    .atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.getOrNull()
    }

    private fun findTypeDef(defs: Map<String, TypeDefinition>, typeName: String): TypeDefinition? =
        defs[typeName] ?: defs.entries.firstOrNull { it.key.equals(typeName, ignoreCase = true) }?.value

    fun defaultToneForType(typeName: String): Tone = when (typeName.trim().lowercase()) {
        "project", "note" -> Tone.BLUE
        "meeting", "event", "idea", "topic" -> Tone.ORANGE
        "place" -> Tone.GREEN
        "essay" -> Tone.PURPLE
        "book" -> Tone.RED
        "person" -> Tone.TEAL
        else -> Tone.BLUE
    }
}
