package md.tolaria.android.core.storage

import md.tolaria.android.core.library.KanbanEngine
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.markdown.NoteDeriver
import md.tolaria.android.model.FileKind
import md.tolaria.android.model.KanbanPresentation
import md.tolaria.android.model.Note
import md.tolaria.android.model.SavedView
import md.tolaria.android.model.Tone
import md.tolaria.android.model.TypeDefinition
import md.tolaria.android.model.VaultSummary
import md.tolaria.android.model.WorkspaceSnapshot
import md.tolaria.android.model.WorkspaceSource
import java.io.File
import java.nio.file.Files

/**
 * Scans a vault directory into a complete [WorkspaceSnapshot] after running write recovery first
 * (L01–L04, L17–L20, L43, L46, R01, R06).
 */
class VaultFileScanner(
    private val recoveryJournal: WriteRecoveryJournal? = null,
) {
    private val ignoredDirs = setOf(".git", "node_modules", ".tolaria", ".laputa", TrashStore.TRASH_DIR_NAME)
    private val ignoredFiles = setOf(".DS_Store", ".gitignore")

    fun scan(vaultRoot: File, summary: VaultSummary): WorkspaceSnapshot {
        recoveryJournal?.recover(vaultRoot)

        val folders = linkedSetOf<String>()
        val markdownFiles = mutableListOf<Pair<String, File>>()
        val otherFiles = mutableListOf<Pair<String, File>>()
        val viewFiles = mutableListOf<Pair<String, File>>()
        val layoutFiles = mutableListOf<Pair<String, File>>()

        fun walk(dir: File, prefix: String) {
            val children = dir.listFiles()?.sortedBy { it.name.lowercase() } ?: return
            for (child in children) {
                if (Files.isSymbolicLink(child.toPath())) continue
                val name = child.name
                val rel = if (prefix.isEmpty()) name else "$prefix/$name"
                if (child.isDirectory) {
                    if (name == ".laputa" && prefix.isEmpty()) {
                        val legacyViews = File(child, "views")
                        if (legacyViews.isDirectory) {
                            legacyViews.listFiles()?.sortedBy { it.name }?.forEach { vf ->
                                if (vf.isFile && SavedViewsEngine.isViewFile(".laputa/views/${vf.name}")) {
                                    viewFiles.add(".laputa/views/${vf.name}" to vf)
                                }
                            }
                        }
                        continue
                    }
                    if (name in ignoredDirs) continue
                    if (name != "views" && name != "layouts" && name != "attachments") {
                        folders.add(rel)
                    }
                    walk(child, rel)
                } else if (child.isFile) {
                    if (name in ignoredFiles) continue
                    when {
                        SavedViewsEngine.isViewFile(rel) -> viewFiles.add(rel to child)
                        KanbanEngine.isLayoutFile(rel) -> layoutFiles.add(rel to child)
                        NoteDeriver.classifyFileKind(rel) == FileKind.MARKDOWN -> markdownFiles.add(rel to child)
                        else -> otherFiles.add(rel to child)
                    }
                }
            }
        }

        if (vaultRoot.exists() && vaultRoot.isDirectory) {
            walk(vaultRoot, "")
        }

        // 1. Parse Type definitions first so notes get accurate icons/tones/schema defaults.
        val rawMarkdownByPath = LinkedHashMap<String, Pair<File, String>>()
        val typeDefs = LinkedHashMap<String, TypeDefinition>()
        for ((rel, file) in markdownFiles) {
            val content = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: continue
            rawMarkdownByPath[rel] = file to content
            NoteDeriver.deriveTypeDefinition(rel, content)?.let { def ->
                typeDefs[def.name] = def
            }
        }

        // 2. Derive Notes
        val derivedNotes = mutableListOf<Note>()
        for ((rel, pair) in rawMarkdownByPath) {
            val (file, content) = pair
            val mod = file.lastModified().takeIf { it > 0L }
            derivedNotes.add(
                NoteDeriver.deriveMarkdownNote(
                    relativePath = rel,
                    rawContent = content,
                    workspaceLabel = summary.label,
                    workspaceAlias = summary.alias,
                    modifiedAt = mod,
                    createdAt = mod,
                    typeDefinitions = typeDefs,
                ),
            )
        }

        // 3. Non-Markdown text and binary entries
        for ((rel, file) in otherFiles) {
            val kind = NoteDeriver.classifyFileKind(rel)
            val mod = file.lastModified().takeIf { it > 0L }
            val textContent = if (kind == FileKind.TEXT && file.length() <= 2 * 1024 * 1024) {
                runCatching { file.readText(Charsets.UTF_8) }.getOrNull()
            } else null
            derivedNotes.add(
                Note(
                    id = rel,
                    path = rel,
                    title = file.name,
                    type = if (kind == FileKind.TEXT) "Text" else "File",
                    typeTone = Tone.GRAY,
                    snippet = textContent?.lines()?.firstOrNull { it.isNotBlank() }?.take(120).orEmpty(),
                    fileKind = kind,
                    modifiedAt = mod,
                    createdAt = mod,
                    workspace = summary.label,
                    workspaceAlias = summary.alias,
                    rawContent = textContent,
                ),
            )
        }

        val resolvedNotes = NoteDeriver.resolveRelationshipTargets(derivedNotes)
            .sortedByDescending { it.modifiedAt ?: 0L }

        val views = viewFiles.mapIndexedNotNull { idx, (rel, file) ->
            val content = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: return@mapIndexedNotNull null
            SavedViewsEngine.parseViewFile(rel, content, idx)
        }.let { SavedViewsEngine.orderedViews(it) }

        val layouts = LinkedHashMap<String, KanbanPresentation>()
        for ((rel, file) in layoutFiles) {
            val content = runCatching { file.readText(Charsets.UTF_8) }.getOrNull() ?: continue
            KanbanEngine.parseLayoutFile(rel, content)?.let { (key, pres) ->
                layouts[key] = pres
            }
        }

        val vaultConfig = VaultConfigCodec.read(vaultRoot)

        return WorkspaceSnapshot(
            source = WorkspaceSource(
                vaultId = summary.id,
                label = summary.label,
                alias = summary.alias,
                vaultPath = vaultRoot.absolutePath,
                isGit = summary.isGit,
                repositoryUrl = if (summary.isGit) summary.location else null,
                isCachedPreview = false,
            ),
            notes = resolvedNotes,
            folderPaths = folders.toList().sorted(),
            typeDefinitions = typeDefs,
            views = views,
            layouts = layouts,
            vaultConfig = vaultConfig,
            selectedNoteId = resolvedNotes.firstOrNull { !it.archived && it.isMarkdown }?.id,
        )
    }
}
