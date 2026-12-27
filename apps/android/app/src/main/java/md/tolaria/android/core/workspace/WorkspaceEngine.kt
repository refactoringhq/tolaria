package md.tolaria.android.core.workspace

import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.markdown.FrontmatterValue
import md.tolaria.android.core.markdown.FrontmatterWriter
import md.tolaria.android.core.markdown.NoteDeriver
import md.tolaria.android.core.markdown.SystemMetadata
import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.core.storage.VaultConfigCodec
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.Note
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.SavedView
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.model.WorkspaceEditResult
import md.tolaria.android.model.WorkspaceSnapshot
import md.tolaria.android.model.WorkspaceWrite
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/**
 * Pure deterministic reducer implementing all 38 workspace operations (W01–W38) with
 * exact disk writes and reversible inverse edits for 100-entry Undo/Redo.
 */
object WorkspaceEngine {
    private val timestampFormatter = DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneId.systemDefault())

    fun apply(
        snapshot: WorkspaceSnapshot,
        edit: WorkspaceEdit,
        nowMs: Long = System.currentTimeMillis(),
    ): WorkspaceEditResult = when (edit) {
        is WorkspaceEdit.HydrateNoteContent -> hydrateNote(snapshot, edit)
        is WorkspaceEdit.HydrateTextFileContent -> hydrateTextFile(snapshot, edit)
        is WorkspaceEdit.UpdateNoteContent -> updateNoteContent(snapshot, edit, nowMs)
        is WorkspaceEdit.UpdateTextFileContent -> updateTextFileContent(snapshot, edit, nowMs)
        is WorkspaceEdit.CreateNote -> createNote(snapshot, edit, nowMs)
        is WorkspaceEdit.DeleteNote -> deleteNote(snapshot, edit)
        is WorkspaceEdit.RestoreNote -> restoreNote(snapshot, edit)
        is WorkspaceEdit.ChangeNoteType -> changeNoteType(snapshot, edit, nowMs)
        is WorkspaceEdit.UpdateProperty -> updateProperty(snapshot, edit, nowMs)
        is WorkspaceEdit.DeleteProperty -> deleteProperty(snapshot, edit, nowMs)
        is WorkspaceEdit.UpdatePropertyDisplayMode -> updatePropertyDisplayMode(snapshot, edit)
        is WorkspaceEdit.AddRelationship -> addRelationship(snapshot, edit, nowMs)
        is WorkspaceEdit.CreateRelationshipTarget -> createRelationshipTarget(snapshot, edit, nowMs)
        is WorkspaceEdit.RemoveRelationship -> removeRelationship(snapshot, edit, nowMs)
        is WorkspaceEdit.RenameNoteFile -> renameNoteFile(snapshot, edit, nowMs)
        is WorkspaceEdit.MoveNoteToFolder -> moveNoteToFolder(snapshot, edit, nowMs)
        is WorkspaceEdit.ToggleFavorite -> toggleFavorite(snapshot, edit, nowMs)
        is WorkspaceEdit.MoveFavorite -> moveFavorite(snapshot, edit, nowMs)
        is WorkspaceEdit.SetArchived -> setFlag(snapshot, edit.noteId, "_archived", edit.archived, nowMs)
        is WorkspaceEdit.SetOrganized -> setFlag(snapshot, edit.noteId, "_organized", edit.organized, nowMs)
        is WorkspaceEdit.BulkEdit -> applyBulk(snapshot, edit, nowMs)
        is WorkspaceEdit.CreateFolder -> createFolder(snapshot, edit)
        is WorkspaceEdit.RenameFolder -> renameFolder(snapshot, edit)
        is WorkspaceEdit.DeleteFolder -> deleteFolder(snapshot, edit)
        is WorkspaceEdit.RestoreFolder -> restoreFolder(snapshot, edit)
        is WorkspaceEdit.CreateTypeDefinition -> createTypeDef(snapshot, edit, nowMs)
        is WorkspaceEdit.UpdateTypeDefinition -> updateTypeDef(snapshot, edit, nowMs)
        is WorkspaceEdit.RenameTypeDefinition -> renameTypeDef(snapshot, edit, nowMs)
        is WorkspaceEdit.MoveTypeSection -> moveTypeSection(snapshot, edit)
        is WorkspaceEdit.DeleteTypeDefinition -> deleteTypeDef(snapshot, edit)
        is WorkspaceEdit.RestoreTypeDefinition -> restoreTypeDef(snapshot, edit, nowMs)
        is WorkspaceEdit.CreateView -> createView(snapshot, edit)
        is WorkspaceEdit.UpdateView -> updateView(snapshot, edit)
        is WorkspaceEdit.MoveView -> moveView(snapshot, edit)
        is WorkspaceEdit.DeleteView -> deleteView(snapshot, edit)
        is WorkspaceEdit.RestoreView -> restoreView(snapshot, edit)
        is WorkspaceEdit.UpdatePrimaryNoteListProperties -> updatePrimaryListProperties(snapshot, edit)
        is WorkspaceEdit.SetDefaultNoteWidth -> setDefaultNoteWidth(snapshot, edit)
    }

    // W01: Hydrate Markdown without write or undo entry
    private fun hydrateNote(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.HydrateNoteContent): WorkspaceEditResult {
        val existing = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val derived = NoteDeriver.deriveMarkdownNote(
            relativePath = existing.relativePath,
            rawContent = edit.rawContent,
            workspaceLabel = existing.workspace,
            workspaceAlias = existing.workspaceAlias,
            modifiedAt = existing.modifiedAt,
            createdAt = existing.createdAt,
            typeDefinitions = snapshot.typeDefinitions,
            previousNote = existing,
        )
        val nextNotes = NoteDeriver.resolveRelationshipTargets(snapshot.notes.map { if (it.id == existing.id) derived else it })
        return WorkspaceEditResult(snapshot = snapshot.copy(notes = nextNotes), writes = emptyList())
    }

    // W02: Hydrate plain text literally without frontmatter synthesis
    private fun hydrateTextFile(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.HydrateTextFileContent): WorkspaceEditResult {
        val existing = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        if (existing.fileKind == FileKind.BINARY) return noOp(snapshot, "Cannot hydrate binary as text")
        val updated = existing.copy(
            rawContent = edit.rawContent,
            snippet = edit.rawContent.lines().firstOrNull { it.isNotBlank() }?.take(120).orEmpty(),
        )
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = snapshot.notes.map { if (it.id == existing.id) updated else it }),
            writes = emptyList(),
        )
    }

    // W03: Save accepted Markdown edit
    private fun updateNoteContent(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdateNoteContent, nowMs: Long): WorkspaceEditResult {
        val existing = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        if (existing.fileKind != FileKind.MARKDOWN) return noOp(snapshot, "Target is not Markdown")
        if (existing.rawContent == edit.content) return noOp(snapshot)

        val derived = NoteDeriver.deriveMarkdownNote(
            relativePath = existing.relativePath,
            rawContent = edit.content,
            workspaceLabel = existing.workspace,
            workspaceAlias = existing.workspaceAlias,
            modifiedAt = nowMs,
            createdAt = existing.createdAt ?: nowMs,
            typeDefinitions = snapshot.typeDefinitions,
            previousNote = existing,
        )
        val nextTypes = snapshot.typeDefinitions.toMutableMap()
        NoteDeriver.deriveTypeDefinition(existing.relativePath, edit.content)?.let { nextTypes[it.name] = it }
        val nextNotes = NoteDeriver.resolveRelationshipTargets(snapshot.notes.map { if (it.id == existing.id) derived else it })
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = nextNotes, typeDefinitions = nextTypes),
            writes = listOf(WorkspaceWrite.SaveNote(existing.relativePath, edit.content)),
            inverseEdit = existing.rawContent?.let { WorkspaceEdit.UpdateNoteContent(existing.id, it) },
        )
    }

    // W04: Save plain text file literally, rejecting binary
    private fun updateTextFileContent(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdateTextFileContent, nowMs: Long): WorkspaceEditResult {
        val existing = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        if (existing.fileKind == FileKind.BINARY) return noOp(snapshot, "Cannot write text to binary file")
        if (existing.rawContent == edit.content) return noOp(snapshot)
        val updated = existing.copy(
            rawContent = edit.content,
            modifiedAt = nowMs,
            snippet = edit.content.lines().firstOrNull { it.isNotBlank() }?.take(120).orEmpty(),
        )
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = snapshot.notes.map { if (it.id == existing.id) updated else it }),
            writes = listOf(WorkspaceWrite.SaveNote(existing.relativePath, edit.content)),
            inverseEdit = existing.rawContent?.let { WorkspaceEdit.UpdateTextFileContent(existing.id, it) },
        )
    }

    // W05: Create note with Type template, schema defaults, and root Note Type creation on clean vault (E03, L32)
    private fun createNote(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.CreateNote, nowMs: Long): WorkspaceEditResult {
        val trimmedTitle = edit.title.trim()
        val typeName = edit.defaults.type?.trim()?.ifEmpty { null } ?: "Note"
        val mergedDefaults = mergeWithTypeDefaults(typeName, edit.defaults, snapshot.typeDefinitions)
        val pathTitle = trimmedTitle.ifEmpty {
            "${WorkspacePathRewriter.slugifyStem(typeName)}-${timestampFormatter.format(Instant.ofEpochMilli(nowMs))}"
        }
        val folder = WorkspacePathRewriter.normalizeFolderPath(mergedDefaults.folderPath)
        val basePath = "${if (folder.isNotEmpty()) "$folder/" else ""}${WorkspacePathRewriter.slugifyStem(pathTitle)}.md"
        val finalPath = WorkspacePathRewriter.uniqueNotePath(snapshot.notes, basePath)
        if (trimmedTitle.isNotEmpty() && finalPath != basePath) {
            return noOp(snapshot, "A note already exists at $basePath")
        }

        val rawContent = buildNewNoteContent(trimmedTitle, typeName, mergedDefaults)
        val writes = mutableListOf<WorkspaceWrite>()
        val nextTypes = snapshot.typeDefinitions.toMutableMap()
        val nextNotesList = snapshot.notes.toMutableList()

        // Ensure built-in Note Type exists once on clean vault creation (L32, W05)
        val hasNoteType = nextTypes.keys.any { it.equals("Note", ignoreCase = true) } ||
            nextNotesList.any { it.relativePath.equals("note.md", ignoreCase = true) || it.relativePath.equals("type/note.md", ignoreCase = true) }
        if (typeName.equals("Note", ignoreCase = true) && !hasNoteType && !snapshot.source.isCachedPreview) {
            val noteTypeRaw = "---\ntype: Type\n_icon: note\ncolor: green\n---\n\n# Note\n"
            NoteDeriver.deriveTypeDefinition("note.md", noteTypeRaw)?.let { nextTypes[it.name] = it }
            nextNotesList.add(
                NoteDeriver.deriveMarkdownNote("note.md", noteTypeRaw, snapshot.source.label, snapshot.source.alias, nowMs, nowMs, nextTypes),
            )
            writes.add(WorkspaceWrite.CreateNote("note.md", noteTypeRaw))
        }

        val newNote = NoteDeriver.deriveMarkdownNote(
            relativePath = finalPath,
            rawContent = rawContent,
            workspaceLabel = snapshot.source.label,
            workspaceAlias = snapshot.source.alias,
            modifiedAt = nowMs,
            createdAt = nowMs,
            typeDefinitions = nextTypes,
        )
        nextNotesList.add(0, newNote)
        writes.add(WorkspaceWrite.CreateNote(finalPath, rawContent))

        val nextFolders = if (folder.isNotEmpty() && folder !in snapshot.folderPaths) {
            (snapshot.folderPaths + folder).sorted()
        } else snapshot.folderPaths

        return WorkspaceEditResult(
            snapshot = snapshot.copy(
                notes = NoteDeriver.resolveRelationshipTargets(nextNotesList),
                typeDefinitions = nextTypes,
                folderPaths = nextFolders,
                selectedNoteId = newNote.id,
            ),
            writes = writes,
            inverseEdit = WorkspaceEdit.DeleteNote(newNote.id),
            createdNoteId = newNote.id,
        )
    }

    private fun mergeWithTypeDefaults(
        typeName: String,
        defaults: CreateNoteDefaults,
        typeDefinitions: Map<String, TypeDefinition>,
    ): CreateNoteDefaults {
        val typeDef = typeDefinitions[typeName]
            ?: typeDefinitions.entries.firstOrNull { it.key.equals(typeName, ignoreCase = true) }?.value
            ?: return defaults
        val mergedProps = LinkedHashMap<String, PropertyValue>()
        for ((k, v) in typeDef.properties) {
            if (k.lowercase() !in setOf("type", "is_a", "title")) mergedProps[k] = v
        }
        mergedProps.putAll(defaults.properties)

        val mergedRels = LinkedHashMap<String, List<String>>()
        typeDef.relationships.forEach { (k, refs) -> if (refs.isNotEmpty()) mergedRels[k] = refs }
        defaults.relationships.forEach { (k, refs) -> if (refs.isNotEmpty()) mergedRels[k] = refs }

        return defaults.copy(
            template = defaults.template ?: typeDef.template,
            properties = mergedProps,
            relationships = mergedRels,
        )
    }

    fun buildNewNoteContent(title: String, typeName: String, defaults: CreateNoteDefaults): String {
        val fm = LinkedHashMap<String, FrontmatterValue>()
        if (title.isNotEmpty()) fm["title"] = FrontmatterWriter.scalarText(title)
        fm["type"] = FrontmatterWriter.scalarText(typeName)
        defaults.status?.trim()?.takeIf { it.isNotEmpty() }?.let { fm["status"] = FrontmatterWriter.scalarText(it) }
        if (defaults.tags.isNotEmpty()) fm["tags"] = FrontmatterWriter.listText(defaults.tags)
        if (defaults.favorite == true) fm["_favorite"] = FrontmatterWriter.scalarBool(true)
        if (defaults.archived == true) fm["_archived"] = FrontmatterWriter.scalarBool(true)
        if (defaults.organized == true) fm["_organized"] = FrontmatterWriter.scalarBool(true)
        for ((k, v) in defaults.properties) {
            fm[k] = FrontmatterWriter.fromPropertyValue(v)
        }
        for ((k, refs) in defaults.relationships) {
            if (refs.size == 1) fm[k] = FrontmatterWriter.scalarText(refs.first())
            else if (refs.size > 1) fm[k] = FrontmatterWriter.listText(refs)
        }
        val tpl = defaults.template?.trimEnd()
        val body = when {
            title.isNotEmpty() -> if (!tpl.isNullOrEmpty()) "\n$tpl\n" else "\n# $title\n\n"
            tpl != null && tpl.trimStart().startsWith("# ") -> "\n$tpl\n"
            !tpl.isNullOrEmpty() -> "\n# \n\n$tpl\n"
            else -> "\n# \n\n"
        }
        return FrontmatterWriter.serialize(fm, body)
    }

    // W06: Delete note capturing original content and position for exact RestoreNote undo
    private fun deleteNote(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.DeleteNote): WorkspaceEditResult {
        val idx = snapshot.notes.indexOfFirst { it.id == edit.noteId }
        if (idx == -1) return noOp(snapshot)
        val removed = snapshot.notes[idx]
        val nextNotes = snapshot.notes.filterNot { it.id == removed.id }
        val nextSelected = if (snapshot.selectedNoteId == removed.id) {
            nextNotes.getOrNull(idx)?.id ?: nextNotes.getOrNull((idx - 1).coerceAtLeast(0))?.id
        } else snapshot.selectedNoteId
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = nextNotes, selectedNoteId = nextSelected),
            writes = listOf(WorkspaceWrite.DeleteNote(removed.relativePath)),
            inverseEdit = WorkspaceEdit.RestoreNote(note = removed, index = idx),
        )
    }

    // W07: Restore note with exact bytes at bounded list position without duplicates
    private fun restoreNote(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RestoreNote): WorkspaceEditResult {
        val note = edit.note
        if (snapshot.notes.any { it.id == note.id || it.relativePath.equals(note.relativePath, ignoreCase = true) }) {
            return noOp(snapshot)
        }
        val nextNotes = snapshot.notes.toMutableList()
        val pos = (edit.index ?: 0).coerceIn(0, nextNotes.size)
        nextNotes.add(pos, note)
        val writes = note.rawContent?.let { listOf(WorkspaceWrite.CreateNote(note.relativePath, it)) } ?: emptyList()
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = NoteDeriver.resolveRelationshipTargets(nextNotes), selectedNoteId = note.id),
            writes = writes,
            inverseEdit = WorkspaceEdit.DeleteNote(note.id),
        )
    }

    // W08: Change note Type
    private fun changeNoteType(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.ChangeNoteType, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val nextType = edit.typeName.trim().ifEmpty { "Note" }
        val updatedRaw = FrontmatterWriter.writeContentValue(raw, "type", FrontmatterWriter.scalarText(nextType))
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W09: Update property (and rename file on explicit nonempty `title` property edit when non-colliding)
    private fun updateProperty(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdateProperty, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val updatedRaw = FrontmatterWriter.writePropertyValue(raw, edit.key, edit.value)
        val contentResult = updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)

        if (edit.key.trim().equals("title", ignoreCase = true) && edit.value is PropertyValue.Text) {
            val newTitle = edit.value.value.trim()
            if (newTitle.isNotEmpty()) {
                val targetStem = WorkspacePathRewriter.slugifyStem(newTitle)
                val renameResult = renameNoteFile(contentResult.snapshot, WorkspaceEdit.RenameNoteFile(note.id, targetStem), nowMs)
                if (renameResult.error == null && renameResult.writes.isNotEmpty()) {
                    return WorkspaceEditResult(
                        snapshot = renameResult.snapshot,
                        writes = contentResult.writes + renameResult.writes,
                        inverseEdit = WorkspaceEdit.BulkEdit(listOfNotNull(renameResult.inverseEdit, contentResult.inverseEdit)),
                    )
                }
            }
        }
        return contentResult
    }

    // W10: Delete property
    private fun deleteProperty(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.DeleteProperty, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val updatedRaw = FrontmatterWriter.writeContentValue(raw, edit.key, null)
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W11: Update per-key property display mode in vault config
    private fun updatePropertyDisplayMode(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdatePropertyDisplayMode): WorkspaceEditResult {
        val prevConfig = snapshot.vaultConfig
        val nextConfig = VaultConfigCodec.withPropertyDisplayMode(prevConfig, edit.key, edit.mode)
        if (nextConfig == prevConfig) return noOp(snapshot)
        return WorkspaceEditResult(
            snapshot = snapshot.copy(vaultConfig = nextConfig),
            writes = listOf(WorkspaceWrite.SaveVaultConfig(nextConfig)),
            inverseEdit = WorkspaceEdit.UpdatePropertyDisplayMode(edit.key, prevConfig.resolvedDisplayModes()[edit.key]),
        )
    }

    // W12: Add relationship avoiding duplicates
    private fun addRelationship(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.AddRelationship, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val key = edit.key.trim().ifEmpty { "related_to" }
        val resolvedTarget = edit.targetRef?.let { WikilinkResolver.parseSingle(it)?.target ?: it }
            ?: WikilinkResolver.resolveNote(snapshot.notes, edit.targetTitle)?.let { WikilinkResolver.targetForNote(it, note) }
            ?: WorkspacePathRewriter.slugifyStem(edit.targetTitle)
        val formattedRef = WikilinkResolver.formatQuotedRef(resolvedTarget)

        val parsed = FrontmatterParser.parse(raw)
        val existingKey = parsed.frontmatter.keys.firstOrNull { SystemMetadata.normalizeKey(it) == SystemMetadata.normalizeKey(key) } ?: key
        val existingRefs = FrontmatterParser.stringList(parsed.frontmatter, existingKey).toMutableList()
        val normNew = WikilinkResolver.normalizeTarget(resolvedTarget)
        if (existingRefs.any { WikilinkResolver.normalizeTarget(WikilinkResolver.parseSingle(it)?.target ?: it) == normNew }) {
            return noOp(snapshot)
        }
        existingRefs.add(formattedRef)
        val nextVal = if (existingRefs.size == 1) FrontmatterWriter.scalarText(existingRefs.first()) else FrontmatterWriter.listText(existingRefs)
        val updatedRaw = FrontmatterWriter.writeContentValue(raw, existingKey, nextVal)
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W13: Create missing relationship target & link source note
    private fun createRelationshipTarget(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.CreateRelationshipTarget, nowMs: Long): WorkspaceEditResult {
        val source = snapshot.noteById(edit.sourceNoteId) ?: return noOp(snapshot)
        val sourceTypeDef = snapshot.typeDefinitions[source.type]
        val inferredType = edit.defaults.type ?: sourceTypeDef?.properties?.entries
            ?.firstOrNull { SystemMetadata.normalizeKey(it.key) == SystemMetadata.normalizeKey(edit.key) }
            ?.value?.asDisplayText()?.trim()?.ifEmpty { null } ?: "Note"
        val folder = edit.defaults.folderPath ?: source.folderPath.ifEmpty { null }
        val createRes = createNote(
            snapshot,
            WorkspaceEdit.CreateNote(
                title = edit.targetTitle,
                defaults = edit.defaults.copy(type = inferredType, folderPath = folder),
            ),
            nowMs,
        )
        if (createRes.error != null || createRes.createdNoteId == null) return createRes
        val createdNote = createRes.snapshot.noteById(createRes.createdNoteId) ?: return createRes
        val targetRef = WikilinkResolver.targetForNote(createdNote, source)
        val linkRes = addRelationship(
            createRes.snapshot,
            WorkspaceEdit.AddRelationship(source.id, edit.key, createdNote.title, targetRef),
            nowMs,
        )
        return WorkspaceEditResult(
            snapshot = linkRes.snapshot.copy(selectedNoteId = source.id),
            writes = createRes.writes + linkRes.writes,
            inverseEdit = WorkspaceEdit.BulkEdit(listOfNotNull(linkRes.inverseEdit, createRes.inverseEdit)),
            createdNoteId = createdNote.id,
        )
    }

    // W14: Remove relationship, dropping key when last ref removed
    private fun removeRelationship(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RemoveRelationship, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val parsed = FrontmatterParser.parse(raw)
        val existingKey = parsed.frontmatter.keys.firstOrNull { SystemMetadata.normalizeKey(it) == SystemMetadata.normalizeKey(edit.key) }
            ?: return noOp(snapshot)
        val normTarget = WikilinkResolver.normalizeTarget(WikilinkResolver.parseSingle(edit.ref)?.target ?: edit.ref)
        val remaining = FrontmatterParser.stringList(parsed.frontmatter, existingKey).filterNot { candidate ->
            WikilinkResolver.normalizeTarget(WikilinkResolver.parseSingle(candidate)?.target ?: candidate) == normTarget
        }
        val nextVal = when (remaining.size) {
            0 -> null
            1 -> FrontmatterWriter.scalarText(remaining.first())
            else -> FrontmatterWriter.listText(remaining)
        }
        val updatedRaw = FrontmatterWriter.writeContentValue(raw, existingKey, nextVal)
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W15: Rename note file & rewrite inbound wikilinks + Type docs
    private fun renameNoteFile(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RenameNoteFile, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val safeStem = WorkspacePathRewriter.validatePortableSegment(edit.filenameStem)
            ?: return noOp(snapshot, "Invalid filename")
        val ext = if (note.filename.contains('.')) ".${note.filename.substringAfterLast('.')}" else ".md"
        val cleanName = if (safeStem.endsWith(ext, ignoreCase = true)) safeStem else "$safeStem$ext"
        val folder = note.folderPath
        val nextPath = if (folder.isNotEmpty()) "$folder/$cleanName" else cleanName
        return moveNoteInternal(snapshot, note, nextPath, nowMs)
    }

    // W16: Move note to folder & rewrite inbound wikilinks + Type docs
    private fun moveNoteToFolder(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.MoveNoteToFolder, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val targetFolder = WorkspacePathRewriter.normalizeFolderPath(edit.folderPath)
        val nextPath = if (targetFolder.isNotEmpty()) "$targetFolder/${note.filename}" else note.filename
        return moveNoteInternal(snapshot, note, nextPath, nowMs)
    }

    private fun moveNoteInternal(snapshot: WorkspaceSnapshot, note: Note, nextPath: String, nowMs: Long): WorkspaceEditResult {
        val prevPath = note.relativePath
        if (nextPath == prevPath) return noOp(snapshot)
        if (snapshot.notes.any { it.id != note.id && it.relativePath.equals(nextPath, ignoreCase = true) }) {
            return noOp(snapshot, "A file already exists at $nextPath")
        }
        val spec = WorkspacePathRewriter.buildNoteRewriteSpec(note, nextPath)
        val movedNote = note.copy(id = nextPath, path = nextPath, modifiedAt = nowMs)
        val replacedNotes = snapshot.notes.map { if (it.id == note.id) movedNote else it }
        val (rewrittenNotes, rewrittenTypes, extraSaves) =
            WorkspacePathRewriter.rewriteNotesAndTypes(replacedNotes, snapshot.typeDefinitions, listOf(spec))

        val writes = mutableListOf<WorkspaceWrite>(WorkspaceWrite.MoveNote(prevPath, nextPath))
        extraSaves.forEach { (path, content) -> writes.add(WorkspaceWrite.SaveNote(path, content)) }
        val nextSelected = if (snapshot.selectedNoteId == note.id) nextPath else snapshot.selectedNoteId
        val nextFolder = movedNote.folderPath
        val nextFolders = if (nextFolder.isNotEmpty() && nextFolder !in snapshot.folderPaths) {
            (snapshot.folderPaths + nextFolder).sorted()
        } else snapshot.folderPaths

        val inverse = if (note.folderPath != movedNote.folderPath) {
            WorkspaceEdit.MoveNoteToFolder(nextPath, note.folderPath)
        } else {
            WorkspaceEdit.RenameNoteFile(nextPath, note.filename.substringBeforeLast('.'))
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(
                notes = rewrittenNotes,
                typeDefinitions = rewrittenTypes,
                folderPaths = nextFolders,
                selectedNoteId = nextSelected,
            ),
            writes = writes,
            inverseEdit = inverse,
        )
    }

    // W17: Toggle favorite & maintain `_favorite_index`
    private fun toggleFavorite(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.ToggleFavorite, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(edit.noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val nextFav = !note.favorite
        var updatedRaw = FrontmatterWriter.writeContentValue(raw, "_favorite", if (nextFav) FrontmatterWriter.scalarBool(true) else null)
        if (nextFav) {
            val nextIdx = (snapshot.notes.filter { it.favorite }.mapNotNull { it.favoriteIndex }.maxOrNull() ?: -1) + 1
            updatedRaw = FrontmatterWriter.writeContentValue(updatedRaw, "_favorite_index", FrontmatterWriter.scalarNum(nextIdx.toDouble()))
        } else {
            updatedRaw = FrontmatterWriter.writeContentValue(updatedRaw, "_favorite_index", null)
        }
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W18: Reorder favorites up/down persisting `_favorite_index`
    private fun moveFavorite(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.MoveFavorite, nowMs: Long): WorkspaceEditResult {
        val ordered = NoteLibraryEngine.orderedFavorites(snapshot.notes, limit = Int.MAX_VALUE).toMutableList()
        val idx = ordered.indexOfFirst { it.id == edit.noteId }
        if (idx == -1) return noOp(snapshot)
        val target = if (edit.direction == MoveDirection.UP) idx - 1 else idx + 1
        if (target !in ordered.indices) return noOp(snapshot)
        val moved = ordered.removeAt(idx)
        ordered.add(target, moved)

        val childEdits = ordered.mapIndexedNotNull { newIndex, favNote ->
            val raw = favNote.rawContent ?: return@mapIndexedNotNull null
            val nextRaw = FrontmatterWriter.writeContentValue(raw, "_favorite_index", FrontmatterWriter.scalarNum(newIndex.toDouble()))
            if (nextRaw == raw) null else WorkspaceEdit.UpdateNoteContent(favNote.id, nextRaw)
        }
        return applyBulk(snapshot, WorkspaceEdit.BulkEdit(childEdits), nowMs)
    }

    // W19 / W20: Set `_archived` or `_organized`
    private fun setFlag(snapshot: WorkspaceSnapshot, noteId: String, key: String, value: Boolean, nowMs: Long): WorkspaceEditResult {
        val note = snapshot.noteById(noteId) ?: return noOp(snapshot)
        val raw = note.rawContent ?: return noOp(snapshot, "Note content not loaded")
        val updatedRaw = FrontmatterWriter.writeContentValue(raw, key, if (value) FrontmatterWriter.scalarBool(true) else null)
        return updateNoteContent(snapshot, WorkspaceEdit.UpdateNoteContent(note.id, updatedRaw), nowMs)
    }

    // W21: Bulk edit validating prerequisites before writing + combined undo
    private fun applyBulk(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.BulkEdit, nowMs: Long): WorkspaceEditResult {
        if (edit.edits.isEmpty()) return noOp(snapshot)
        var current = snapshot
        val writes = mutableListOf<WorkspaceWrite>()
        val inverses = mutableListOf<WorkspaceEdit>()
        for (child in edit.edits) {
            val res = apply(current, child, nowMs)
            if (res.error != null) return noOp(snapshot, res.error)
            current = res.snapshot
            writes.addAll(res.writes)
            res.inverseEdit?.let { inverses.add(it) }
        }
        val combinedInverse = if (inverses.isEmpty()) null else WorkspaceEdit.BulkEdit(inverses.reversed())
        return WorkspaceEditResult(snapshot = current, writes = writes, inverseEdit = combinedInverse)
    }

    // W22: Create folder
    private fun createFolder(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.CreateFolder): WorkspaceEditResult {
        val safeName = WorkspacePathRewriter.validatePortableSegment(edit.name)
            ?: return noOp(snapshot, "Invalid folder name")
        val parent = WorkspacePathRewriter.normalizeFolderPath(edit.parentPath)
        val path = if (parent.isNotEmpty()) "$parent/$safeName" else safeName
        if (folderOrFileExists(snapshot, path)) return noOp(snapshot, "Folder or file already exists: $path")
        val nextFolders = (snapshot.folderPaths + path).distinct().sorted()
        return WorkspaceEditResult(
            snapshot = snapshot.copy(folderPaths = nextFolders),
            writes = listOf(WorkspaceWrite.CreateFolder(path)),
            inverseEdit = WorkspaceEdit.DeleteFolder(path),
        )
    }

    // W23: Rename folder subtree rewriting paths, wikilinks, and Type references while excluding similarly prefixed siblings
    private fun renameFolder(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RenameFolder): WorkspaceEditResult {
        val oldPath = WorkspacePathRewriter.normalizeFolderPath(edit.folderPath)
        val safeName = WorkspacePathRewriter.validatePortableSegment(edit.name) ?: return noOp(snapshot, "Invalid folder name")
        val parent = oldPath.substringBeforeLast('/', "")
        val nextPath = if (parent.isNotEmpty()) "$parent/$safeName" else safeName
        if (oldPath.isEmpty() || oldPath == nextPath) return noOp(snapshot)
        if (folderOrFileExists(snapshot, nextPath)) return noOp(snapshot, "Target folder already exists: $nextPath")

        val specs = mutableListOf<WikilinkRewriteSpec>()
        val movedNotes = snapshot.notes.map { note ->
            if (WorkspacePathRewriter.folderContains(oldPath, note.folderPath)) {
                val dest = WorkspacePathRewriter.renameSubtreePath(note.relativePath, oldPath, nextPath)
                specs.add(WorkspacePathRewriter.buildNoteRewriteSpec(note, dest))
                note.copy(id = dest, path = dest)
            } else note
        }
        val (rewrittenNotes, rewrittenTypes, extraSaves) =
            WorkspacePathRewriter.rewriteNotesAndTypes(movedNotes, snapshot.typeDefinitions, specs)
        val nextFolders = snapshot.folderPaths.map { f ->
            if (WorkspacePathRewriter.folderContains(oldPath, f)) {
                WorkspacePathRewriter.renameSubtreePath(f, oldPath, nextPath)
            } else f
        }.distinct().sorted()

        val writes = mutableListOf<WorkspaceWrite>(WorkspaceWrite.RenameFolder(oldPath, nextPath))
        extraSaves.forEach { (p, c) -> writes.add(WorkspaceWrite.SaveNote(p, c)) }
        val nextSelected = snapshot.selectedNoteId?.let { id ->
            val parentDir = id.substringBeforeLast('/', "")
            if (WorkspacePathRewriter.folderContains(oldPath, parentDir)) {
                WorkspacePathRewriter.renameSubtreePath(id, oldPath, nextPath)
            } else id
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(
                notes = rewrittenNotes,
                typeDefinitions = rewrittenTypes,
                folderPaths = nextFolders,
                selectedNoteId = nextSelected,
            ),
            writes = writes,
            inverseEdit = WorkspaceEdit.RenameFolder(nextPath, oldPath.substringAfterLast('/')),
        )
    }

    // W24: Delete folder subtree preserving full restoration undo
    private fun deleteFolder(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.DeleteFolder): WorkspaceEditResult {
        val path = WorkspacePathRewriter.normalizeFolderPath(edit.folderPath)
        if (path.isEmpty()) return noOp(snapshot)
        val removedNotes = snapshot.notes.filter { WorkspacePathRewriter.folderContains(path, it.folderPath) }
        val keptNotes = snapshot.notes.filterNot { WorkspacePathRewriter.folderContains(path, it.folderPath) }
        val nextFolders = snapshot.folderPaths.filterNot { WorkspacePathRewriter.folderContains(path, it) }
        val nextSelected = if (snapshot.selectedNoteId != null && keptNotes.none { it.id == snapshot.selectedNoteId }) {
            keptNotes.firstOrNull()?.id
        } else snapshot.selectedNoteId

        val restoreEdits = buildList<WorkspaceEdit> {
            add(WorkspaceEdit.RestoreFolder(path))
            removedNotes.forEach { add(WorkspaceEdit.RestoreNote(it)) }
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = keptNotes, folderPaths = nextFolders, selectedNoteId = nextSelected),
            writes = listOf(WorkspaceWrite.DeleteFolder(path)),
            inverseEdit = WorkspaceEdit.BulkEdit(restoreEdits),
        )
    }

    // W25: Restore folder
    private fun restoreFolder(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RestoreFolder): WorkspaceEditResult {
        val path = WorkspacePathRewriter.normalizeFolderPath(edit.path)
        if (path.isEmpty()) return noOp(snapshot)
        val nextFolders = (snapshot.folderPaths + path).distinct().sorted()
        return WorkspaceEditResult(
            snapshot = snapshot.copy(folderPaths = nextFolders),
            writes = listOf(WorkspaceWrite.CreateFolder(path)),
            inverseEdit = WorkspaceEdit.DeleteFolder(path),
        )
    }

    // W26: Create Type definition rejecting equivalent names & collisions
    private fun createTypeDef(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.CreateTypeDefinition, nowMs: Long): WorkspaceEditResult {
        val name = edit.typeName.trim()
        if (name.isEmpty()) return noOp(snapshot, "Type name required")
        val slug = WorkspacePathRewriter.slugifyStem(name)
        val existingEquivalent = snapshot.typeDefinitions.keys.any {
            it.equals(name, ignoreCase = true) || WorkspacePathRewriter.slugifyStem(it) == slug
        }
        if (existingEquivalent) return noOp(snapshot, "Type $name already exists")
        val path = "$slug.md"
        if (snapshot.notes.any { it.relativePath.equals(path, ignoreCase = true) }) {
            return noOp(snapshot, "File already exists at $path")
        }
        val nextOrder = (snapshot.typeDefinitions.values.mapNotNull { it.order }.maxOrNull() ?: -1) + 1
        val raw = "---\ntype: Type\n_icon: note\n_order: $nextOrder\n---\n\n# $name\n"
        val def = NoteDeriver.deriveTypeDefinition(path, raw) ?: return noOp(snapshot)
        val note = NoteDeriver.deriveMarkdownNote(path, raw, snapshot.source.label, snapshot.source.alias, nowMs, nowMs, snapshot.typeDefinitions + (def.name to def))
        return WorkspaceEditResult(
            snapshot = snapshot.copy(
                notes = snapshot.notes + note,
                typeDefinitions = snapshot.typeDefinitions + (def.name to def),
            ),
            writes = listOf(WorkspaceWrite.CreateNote(path, raw)),
            inverseEdit = WorkspaceEdit.DeleteTypeDefinition(def.name),
        )
    }

    // W27: Update Type definition
    private fun updateTypeDef(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdateTypeDefinition, nowMs: Long): WorkspaceEditResult {
        val existing = snapshot.typeDefinitions[edit.typeName] ?: return noOp(snapshot)
        val raw = existing.rawContent ?: "---\ntype: Type\n---\n\n# ${edit.typeName}\n"
        val nextRaw = applyTypePatchToMarkdown(raw, edit.patch)
        val updatedDef = NoteDeriver.deriveTypeDefinition(existing.path, nextRaw) ?: return noOp(snapshot)
        val nextTypes = snapshot.typeDefinitions + (edit.typeName to updatedDef)
        val nextNotes = snapshot.notes.map { n ->
            when {
                n.relativePath == existing.path ->
                    NoteDeriver.deriveMarkdownNote(existing.path, nextRaw, n.workspace, n.workspaceAlias, nowMs, n.createdAt, nextTypes)
                NoteLibraryEngine.canonicalTypeMatches(n.type, edit.typeName) && n.rawContent != null ->
                    NoteDeriver.deriveMarkdownNote(n.relativePath, n.rawContent, n.workspace, n.workspaceAlias, n.modifiedAt, n.createdAt, nextTypes)
                else -> n
            }
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = nextNotes, typeDefinitions = nextTypes),
            writes = listOf(WorkspaceWrite.SaveNote(existing.path, nextRaw)),
            inverseEdit = WorkspaceEdit.RestoreTypeDefinition(edit.typeName, existing),
        )
    }

    private fun applyTypePatchToMarkdown(raw: String, patch: TypeDefinitionPatch): String {
        val parsed = FrontmatterParser.parse(raw)
        var fm = LinkedHashMap(parsed.frontmatter)
        fm = FrontmatterWriter.writeValue(fm, "type", FrontmatterWriter.scalarText("Type"))
        when {
            patch.clearLabel -> fm = FrontmatterWriter.writeValue(fm, "_sidebar_label", null)
            patch.label != null -> fm = FrontmatterWriter.writeValue(fm, "_sidebar_label", FrontmatterWriter.scalarText(patch.label))
        }
        when {
            patch.clearIcon -> fm = FrontmatterWriter.writeValue(fm, "_icon", null)
            patch.icon != null -> fm = FrontmatterWriter.writeValue(fm, "_icon", FrontmatterWriter.scalarText(patch.icon))
        }
        when {
            patch.clearColor -> fm = FrontmatterWriter.writeValue(fm, "color", null)
            patch.color != null -> fm = FrontmatterWriter.writeValue(fm, "color", FrontmatterWriter.scalarText(patch.color))
        }
        patch.order?.let { fm = FrontmatterWriter.writeValue(fm, "_order", FrontmatterWriter.scalarNum(it.toDouble())) }
        when {
            patch.clearSort -> fm = FrontmatterWriter.writeValue(fm, "_sort", null)
            patch.sort != null -> fm = FrontmatterWriter.writeValue(fm, "_sort", FrontmatterWriter.scalarText(patch.sort))
        }
        patch.view?.let { fm = FrontmatterWriter.writeValue(fm, "view", FrontmatterWriter.scalarText(it)) }
        patch.visible?.let { v ->
            fm = FrontmatterWriter.writeValue(fm, "visible", if (!v) FrontmatterWriter.scalarBool(false) else null)
        }
        when {
            patch.clearTemplate -> fm = FrontmatterWriter.writeValue(fm, "template", null)
            patch.template != null -> fm = FrontmatterWriter.writeValue(fm, "template", FrontmatterWriter.scalarText(patch.template))
        }
        patch.listPropertiesDisplay?.let { list ->
            fm = FrontmatterWriter.writeValue(fm, "_list_properties_display", if (list.isEmpty()) null else FrontmatterWriter.listText(list))
        }
        if (patch.properties != null || patch.relationships != null) {
            val schemaProps = patch.properties ?: FrontmatterParser.customProperties(fm)
            val schemaRels = patch.relationships ?: FrontmatterParser.relationships(fm)
            val oldSchemaKeys = (FrontmatterParser.customProperties(fm).keys + FrontmatterParser.relationships(fm).keys).toSet()
            oldSchemaKeys.forEach { fm.remove(it) }
            schemaProps.forEach { (k, v) -> fm[k] = FrontmatterWriter.fromPropertyValue(v) }
            schemaRels.forEach { (k, refs) ->
                if (refs.size == 1) fm[k] = FrontmatterWriter.scalarText(refs.first())
                else if (refs.size > 1) fm[k] = FrontmatterWriter.listText(refs)
            }
        }
        return FrontmatterWriter.serialize(fm, parsed.body, parsed.lineEnding)
    }

    // W28: Rename Type definition & rewrite assigned notes + wikilinks
    private fun renameTypeDef(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RenameTypeDefinition, nowMs: Long): WorkspaceEditResult {
        val existing = snapshot.typeDefinitions[edit.typeName] ?: return noOp(snapshot)
        val nextName = edit.nextTypeName.trim()
        if (nextName.isEmpty() || nextName == edit.typeName) return noOp(snapshot)
        val nextSlug = WorkspacePathRewriter.slugifyStem(nextName)
        if (snapshot.typeDefinitions.keys.any { it != edit.typeName && (it.equals(nextName, ignoreCase = true) || WorkspacePathRewriter.slugifyStem(it) == nextSlug) }) {
            return noOp(snapshot, "Type $nextName already exists")
        }
        val folder = existing.path.substringBeforeLast('/', "")
        val nextPath = if (folder.isNotEmpty()) "$folder/$nextSlug.md" else "$nextSlug.md"
        if (nextPath != existing.path && snapshot.notes.any { it.relativePath.equals(nextPath, ignoreCase = true) }) {
            return noOp(snapshot, "File already exists at $nextPath")
        }

        val parsed = FrontmatterParser.parse(existing.rawContent ?: "---\ntype: Type\n---\n\n# $nextName\n")
        val updatedBody = parsed.body.replaceFirst(Regex("(?m)^#\\s+.*$"), "# $nextName")
        val nextRaw = FrontmatterWriter.serialize(parsed.frontmatter, updatedBody, parsed.lineEnding)
        val nextDef = NoteDeriver.deriveTypeDefinition(nextPath, nextRaw)?.copy(name = nextName) ?: return noOp(snapshot)

        val nextTypes = snapshot.typeDefinitions.toMutableMap().apply {
            remove(edit.typeName)
            put(nextName, nextDef)
        }
        val writes = mutableListOf<WorkspaceWrite>()
        if (nextPath != existing.path) writes.add(WorkspaceWrite.MoveNote(existing.path, nextPath))
        writes.add(WorkspaceWrite.SaveNote(nextPath, nextRaw))

        val updatedNotes = snapshot.notes.map { note ->
            when {
                note.relativePath == existing.path ->
                    NoteDeriver.deriveMarkdownNote(nextPath, nextRaw, note.workspace, note.workspaceAlias, nowMs, note.createdAt, nextTypes)
                NoteLibraryEngine.canonicalTypeMatches(note.type, edit.typeName) && note.rawContent != null -> {
                    val rewritten = FrontmatterWriter.writeContentValue(note.rawContent, "type", FrontmatterWriter.scalarText(nextName))
                    writes.add(WorkspaceWrite.SaveNote(note.relativePath, rewritten))
                    NoteDeriver.deriveMarkdownNote(note.relativePath, rewritten, note.workspace, note.workspaceAlias, nowMs, note.createdAt, nextTypes)
                }
                else -> note
            }
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = updatedNotes, typeDefinitions = nextTypes),
            writes = writes,
            inverseEdit = WorkspaceEdit.RenameTypeDefinition(nextName, edit.typeName),
        )
    }

    // W29: Reorder Type sections
    private fun moveTypeSection(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.MoveTypeSection): WorkspaceEditResult {
        val ordered = snapshot.typeDefinitions.values
            .sortedWith(compareBy<TypeDefinition>({ it.order == null }, { it.order ?: Int.MAX_VALUE }, { it.name.lowercase() }))
            .toMutableList()
        val idx = ordered.indexOfFirst { it.name == edit.typeName }
        if (idx == -1) return noOp(snapshot)
        val target = if (edit.direction == MoveDirection.UP) idx - 1 else idx + 1
        if (target !in ordered.indices) return noOp(snapshot)
        val moved = ordered.removeAt(idx)
        ordered.add(target, moved)

        val childEdits = ordered.mapIndexed { i, def ->
            WorkspaceEdit.UpdateTypeDefinition(def.name, TypeDefinitionPatch(order = i))
        }
        return applyBulk(snapshot, WorkspaceEdit.BulkEdit(childEdits), System.currentTimeMillis())
    }

    // W30: Delete Type definition
    private fun deleteTypeDef(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.DeleteTypeDefinition): WorkspaceEditResult {
        val existing = snapshot.typeDefinitions[edit.typeName] ?: return noOp(snapshot)
        val nextTypes = snapshot.typeDefinitions - edit.typeName
        val nextNotes = snapshot.notes.filterNot { it.relativePath == existing.path }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = nextNotes, typeDefinitions = nextTypes),
            writes = listOf(WorkspaceWrite.DeleteNote(existing.path)),
            inverseEdit = WorkspaceEdit.RestoreTypeDefinition(edit.typeName, existing),
        )
    }

    // W31: Restore Type definition
    private fun restoreTypeDef(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RestoreTypeDefinition, nowMs: Long): WorkspaceEditResult {
        val def = edit.definition
        val raw = def.rawContent ?: "---\ntype: Type\n---\n\n# ${edit.typeName}\n"
        val nextTypes = snapshot.typeDefinitions + (edit.typeName to def)
        val note = NoteDeriver.deriveMarkdownNote(def.path, raw, snapshot.source.label, snapshot.source.alias, nowMs, nowMs, nextTypes)
        val nextNotes = snapshot.notes.filterNot { it.relativePath == def.path } + note
        return WorkspaceEditResult(
            snapshot = snapshot.copy(notes = nextNotes, typeDefinitions = nextTypes),
            writes = listOf(WorkspaceWrite.SaveNote(def.path, raw)),
            inverseEdit = WorkspaceEdit.DeleteTypeDefinition(edit.typeName),
        )
    }

    // W32: Create Saved View
    private fun createView(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.CreateView): WorkspaceEditResult {
        val filename = SavedViewsEngine.createUniqueFilename(edit.definition.name, snapshot.views.map { it.filename })
        val order = edit.definition.order ?: SavedViewsEngine.nextOrder(snapshot.views)
        val def = edit.definition.copy(order = order)
        val view = SavedView(id = SavedViewsEngine.viewIdForFilename(filename), filename = filename, definition = def)
        val yaml = SavedViewsEngine.serializeViewYaml(def)
        val nextViews = SavedViewsEngine.orderedViews(snapshot.views + view)
        return WorkspaceEditResult(
            snapshot = snapshot.copy(views = nextViews),
            writes = listOf(WorkspaceWrite.SaveView(view.relativePath, yaml)),
            inverseEdit = WorkspaceEdit.DeleteView(view.id),
        )
    }

    // W33: Update Saved View
    private fun updateView(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdateView): WorkspaceEditResult {
        val existing = snapshot.views.firstOrNull { it.id == edit.viewId } ?: return noOp(snapshot)
        val updated = existing.copy(definition = edit.definition)
        val yaml = SavedViewsEngine.serializeViewYaml(edit.definition)
        val nextViews = SavedViewsEngine.orderedViews(snapshot.views.map { if (it.id == existing.id) updated else it })
        return WorkspaceEditResult(
            snapshot = snapshot.copy(views = nextViews),
            writes = listOf(WorkspaceWrite.SaveView(existing.relativePath, yaml)),
            inverseEdit = WorkspaceEdit.UpdateView(existing.id, existing.definition),
        )
    }

    // W34: Reorder Saved Views with dense ordering
    private fun moveView(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.MoveView): WorkspaceEditResult {
        val moved = SavedViewsEngine.moveView(snapshot.views, edit.viewId, edit.direction) ?: return noOp(snapshot)
        val writes = moved.map { WorkspaceWrite.SaveView(it.relativePath, SavedViewsEngine.serializeViewYaml(it.definition)) }
        val inverseDirection = if (edit.direction == MoveDirection.UP) MoveDirection.DOWN else MoveDirection.UP
        return WorkspaceEditResult(
            snapshot = snapshot.copy(views = moved),
            writes = writes,
            inverseEdit = WorkspaceEdit.MoveView(edit.viewId, inverseDirection),
        )
    }

    // W35: Delete Saved View
    private fun deleteView(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.DeleteView): WorkspaceEditResult {
        val idx = snapshot.views.indexOfFirst { it.id == edit.viewId }
        if (idx == -1) return noOp(snapshot)
        val removed = snapshot.views[idx]
        return WorkspaceEditResult(
            snapshot = snapshot.copy(views = snapshot.views.filterNot { it.id == removed.id }),
            writes = listOf(WorkspaceWrite.DeleteView(removed.relativePath)),
            inverseEdit = WorkspaceEdit.RestoreView(removed, idx),
        )
    }

    // W36: Restore Saved View without duplicates
    private fun restoreView(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.RestoreView): WorkspaceEditResult {
        if (snapshot.views.any { it.id == edit.view.id }) return noOp(snapshot)
        val next = snapshot.views.toMutableList()
        val pos = (edit.index ?: next.size).coerceIn(0, next.size)
        next.add(pos, edit.view)
        val yaml = SavedViewsEngine.serializeViewYaml(edit.view.definition)
        return WorkspaceEditResult(
            snapshot = snapshot.copy(views = SavedViewsEngine.orderedViews(next)),
            writes = listOf(WorkspaceWrite.SaveView(edit.view.relativePath, yaml)),
            inverseEdit = WorkspaceEdit.DeleteView(edit.view.id),
        )
    }

    // W37: Update primary Inbox / All Notes display chips & optional file visibility
    private fun updatePrimaryListProperties(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.UpdatePrimaryNoteListProperties): WorkspaceEditResult {
        val prev = snapshot.vaultConfig
        val next = VaultConfigCodec.withPrimaryListProperties(prev, edit.target, edit.listPropertiesDisplay, edit.allNotesFileVisibility)
        if (next == prev) return noOp(snapshot)
        val prevList = if (edit.target == md.tolaria.android.model.PrimaryListTarget.INBOX) {
            prev.inbox?.noteListProperties.orEmpty()
        } else {
            prev.allNotes?.noteListProperties.orEmpty()
        }
        return WorkspaceEditResult(
            snapshot = snapshot.copy(vaultConfig = next),
            writes = listOf(WorkspaceWrite.SaveVaultConfig(next)),
            inverseEdit = WorkspaceEdit.UpdatePrimaryNoteListProperties(edit.target, prevList, prev.allNotes?.fileVisibility),
        )
    }

    // W38: Set default vault note width (no write if unchanged)
    private fun setDefaultNoteWidth(snapshot: WorkspaceSnapshot, edit: WorkspaceEdit.SetDefaultNoteWidth): WorkspaceEditResult {
        val prev = snapshot.vaultConfig
        if (prev.resolvedDefaultNoteWidth() == edit.mode && prev.defaultNoteWidth != null) return noOp(snapshot)
        val next = VaultConfigCodec.withDefaultNoteWidth(prev, edit.mode)
        return WorkspaceEditResult(
            snapshot = snapshot.copy(vaultConfig = next),
            writes = listOf(WorkspaceWrite.SaveVaultConfig(next)),
            inverseEdit = WorkspaceEdit.SetDefaultNoteWidth(prev.resolvedDefaultNoteWidth()),
        )
    }

    private fun folderOrFileExists(snapshot: WorkspaceSnapshot, path: String): Boolean {
        val lower = path.lowercase()
        return snapshot.folderPaths.any { it.lowercase() == lower } ||
            snapshot.notes.any { it.relativePath.lowercase() == lower || it.folderPath.lowercase() == lower }
    }

    private fun noOp(snapshot: WorkspaceSnapshot, error: String? = null) =
        WorkspaceEditResult(snapshot = snapshot, writes = emptyList(), error = error)
}
