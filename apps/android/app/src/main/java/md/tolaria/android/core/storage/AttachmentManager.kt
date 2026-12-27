package md.tolaria.android.core.storage

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import md.tolaria.android.model.Note
import java.io.File
import java.io.IOException

data class ImportedAttachment(
    val relativePath: String,
    val displayName: String,
    val isImage: Boolean,
    val markdownInsertion: String,
)

/**
 * Handles portable vault attachment imports into `attachments/` under sanitized unique timestamped names,
 * safe local preview resolution rejecting traversal/base64, and PDF HTML generation (E16, E17, L38, V34).
 */
object AttachmentManager {
    private val imageExtensions = setOf("png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "tif", "tiff")

    fun importBytes(
        vaultRoot: File,
        originalFilename: String,
        bytes: ByteArray,
        mimeType: String? = null,
        timestampMs: Long = System.currentTimeMillis(),
    ): ImportedAttachment {
        val safeName = sanitizeFilename(originalFilename)
        val baseDir = File(vaultRoot, "attachments")
        baseDir.mkdirs()

        var candidateName = "$timestampMs-$safeName"
        var counter = 2
        while (File(baseDir, candidateName).exists()) {
            val dot = safeName.lastIndexOf('.')
            candidateName = if (dot > 0) {
                "$timestampMs-${safeName.substring(0, dot)}-$counter${safeName.substring(dot)}"
            } else {
                "$timestampMs-$safeName-$counter"
            }
            counter++
        }

        val relativePath = "attachments/$candidateName"
        val dest = SafeAtomicFileStore.resolveSafeFile(vaultRoot, relativePath)
        SafeAtomicFileStore.writeBytesAtomically(dest, bytes)

        val ext = safeName.substringAfterLast('.', "").lowercase()
        val isImage = (mimeType?.startsWith("image/", ignoreCase = true) == true) || ext in imageExtensions
        val destMarkdown = if (relativePath.contains(' ')) "<$relativePath>" else relativePath
        val insertion = if (isImage) {
            "![$safeName]($destMarkdown)"
        } else {
            "[$safeName]($destMarkdown)"
        }
        return ImportedAttachment(
            relativePath = relativePath,
            displayName = safeName,
            isImage = isImage,
            markdownInsertion = insertion,
        )
    }

    fun importFromUri(context: Context, vaultRoot: File, uri: Uri): ImportedAttachment {
        val mime = context.contentResolver.getType(uri)
        val displayName = queryDisplayName(context, uri) ?: uri.lastPathSegment?.substringAfterLast('/') ?: "attachment"
        val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            ?: throw IOException("Unable to read selected attachment")
        return importBytes(vaultRoot, displayName, bytes, mime)
    }

    /**
     * Resolves an attachment destination inside [vaultRoot], handling angle-wrapped paths and rejecting traversal (E17).
     */
    fun resolveLocalAttachment(vaultRoot: File, rawDestination: String, noteFolder: String = ""): File? {
        val unwrapped = rawDestination.trim().removePrefix("<").removeSuffix(">").trim()
        if (unwrapped.isEmpty() || unwrapped.startsWith("http://") || unwrapped.startsWith("https://") || unwrapped.startsWith("data:")) {
            return null
        }
        val decoded = runCatching { java.net.URLDecoder.decode(unwrapped, "UTF-8") }.getOrDefault(unwrapped)
        val candidates = buildList {
            add(decoded)
            if (noteFolder.isNotEmpty() && !decoded.startsWith("/")) {
                add("$noteFolder/$decoded")
            }
        }
        for (candidate in candidates) {
            val file = runCatching { SafeAtomicFileStore.resolveSafeFile(vaultRoot, candidate) }.getOrNull()
            if (file != null && file.exists() && file.isFile) return file
        }
        return null
    }

    fun buildPdfExportHtml(note: Note, bodyHtml: String): String {
        val escapedTitle = escapeHtml(note.title)
        return """<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>$escapedTitle</title>
<style>
body { color: #32302B; font-family: Roboto, sans-serif; font-size: 15px; line-height: 1.55; margin: 36px; }
main { max-width: 720px; margin: 0 auto; }
h1 { font-size: 28px; border-bottom: 1px solid #EAE9E6; padding-bottom: 12px; margin: 0 0 20px; }
h2 { font-size: 20px; margin: 24px 0 10px; }
h3 { font-size: 17px; margin: 18px 0 8px; }
blockquote { border-left: 3px solid #155DFF; padding-left: 14px; color: #6E6B66; margin: 14px 0; }
code { background: #F0EFEC; padding: 2px 5px; border-radius: 4px; font-family: monospace; }
pre { background: #F0EFEC; padding: 12px; border-radius: 8px; white-space: pre-wrap; }
table { border-collapse: collapse; width: 100%; margin: 14px 0; }
th, td { border: 1px solid #EAE9E6; padding: 8px 10px; text-align: left; }
a { color: #155DFF; }
</style>
</head>
<body><main>$bodyHtml</main></body>
</html>"""
    }

    fun pdfFilenameForNote(note: Note): String {
        val stem = note.filename.replace(Regex("\\.(?:md|markdown)$", RegexOption.IGNORE_CASE), "")
            .ifBlank { note.title }
        return "${sanitizeFilename(stem).take(96)}.pdf"
    }

    private fun sanitizeFilename(raw: String): String {
        val cleaned = raw.trim()
            .replace(Regex("[<>:\"/\\\\|?*\\x00-\\x1F]"), "_")
            .replace(Regex("\\s+"), "_")
            .trim('.')
        return cleaned.ifEmpty { "attachment" }.take(120)
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? {
        return runCatching {
            context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
        }.getOrNull()
    }

    private fun escapeHtml(text: String): String =
        text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
}
