package md.tolaria.android.core.storage

import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.nio.file.Files
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

data class NoteRevision(
    val id: String,
    val timestampMs: Long,
    val stampLabel: String,
    val summary: String,
    val content: String,
    val source: String = "session", // "git" or "session"
)

enum class DiffLineKind { UNCHANGED, REMOVED, ADDED }

data class DiffLine(
    val kind: DiffLineKind,
    val text: String,
)

/**
 * Computes aligned line-by-line body diffs matching prototype `comparison()` in note-tools.js.
 */
object MarkdownLineDiff {
    fun compare(beforeBody: String, afterBody: String): List<DiffLine> {
        val old = beforeBody.lines().filter { it.isNotBlank() }
        val next = afterBody.lines().filter { it.isNotBlank() }
        val positions = HashMap<String, ArrayDeque<Int>>()
        for (i in next.indices.reversed()) {
            positions.getOrPut(next[i]) { ArrayDeque() }.addLast(i)
        }
        val rows = mutableListOf<DiffLine>()
        var cursor = 0
        for (line in old) {
            val indexes = positions[line]
            while (indexes != null && indexes.isNotEmpty() && indexes.last() < cursor) {
                indexes.removeLast()
            }
            if (indexes == null || indexes.isEmpty()) {
                rows.add(DiffLine(DiffLineKind.REMOVED, line))
                continue
            }
            val nextMatch = indexes.removeLast()
            while (cursor < nextMatch) {
                rows.add(DiffLine(DiffLineKind.ADDED, next[cursor++]))
            }
            rows.add(DiffLine(DiffLineKind.UNCHANGED, next[cursor++]))
        }
        while (cursor < next.size) {
            rows.add(DiffLine(DiffLineKind.ADDED, next[cursor++]))
        }
        return rows
    }
}

/**
 * Exports a real portable `.zip` archive of a vault's notes and attachments
 * (excluding `.git`, `.tolaria-trash`, `node_modules`).
 */
object VaultExporter {
    private val ignoredDirs = setOf(".git", "node_modules", TrashStore.TRASH_DIR_NAME)

    fun exportVaultToZip(vaultRoot: File, vaultName: String, outputDir: File): File {
        outputDir.mkdirs()
        val safeName = vaultName
            .replace(Regex("[^A-Za-z0-9._ -]+"), "-")
            .trim()
            .ifBlank { "Tolaria-Vault" }
        val zipFile = File(outputDir, "$safeName.zip")
        val tmpFile = File(outputDir, "$safeName.zip.tmp")

        ZipOutputStream(BufferedOutputStream(FileOutputStream(tmpFile))).use { zos ->
            fun walk(dir: File, prefix: String) {
                val children = dir.listFiles()?.sortedBy { it.name.lowercase() } ?: return
                for (child in children) {
                    if (Files.isSymbolicLink(child.toPath())) continue
                    val rel = if (prefix.isEmpty()) child.name else "$prefix/${child.name}"
                    if (child.isDirectory) {
                        if (child.name in ignoredDirs) continue
                        walk(child, rel)
                    } else if (child.isFile) {
                        zos.putNextEntry(ZipEntry(rel))
                        FileInputStream(child).use { it.copyTo(zos) }
                        zos.closeEntry()
                    }
                }
            }
            if (vaultRoot.isDirectory) walk(vaultRoot, "")
        }

        if (zipFile.exists()) zipFile.delete()
        if (!tmpFile.renameTo(zipFile)) {
            tmpFile.copyTo(zipFile, overwrite = true)
            tmpFile.delete()
        }
        return zipFile
    }
}
