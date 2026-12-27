package md.tolaria.android.core.storage

import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.UUID

/**
 * Provides path-confined, symlink-safe, atomic filesystem operations (R05, R06, V10, V11).
 */
object SafeAtomicFileStore {

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    fun sha256Hex(text: String): String = sha256Hex(text.toByteArray(Charsets.UTF_8))

    fun validateRelativePath(relativePath: String): String {
        val normalized = relativePath.replace('\\', '/').trim().trim('/')
        require(normalized.isNotEmpty()) { "Path must not be blank" }
        require(!normalized.contains("://")) { "URI paths are not allowed: $relativePath" }
        val segments = normalized.split('/')
        for (segment in segments) {
            require(segment.isNotEmpty() && segment != "." && segment != "..") {
                "Unsafe path segment in $relativePath"
            }
            require(!segment.contains('\u0000')) { "Null byte in path" }
        }
        return segments.joinToString("/")
    }

    /**
     * Resolves [relativePath] inside [vaultRoot], rejecting path traversal and symlinks along the path.
     */
    fun resolveSafeFile(vaultRoot: File, relativePath: String): File {
        val cleanRelative = validateRelativePath(relativePath)
        val canonicalRoot = vaultRoot.canonicalFile
        var cursor = canonicalRoot
        val segments = cleanRelative.split('/')
        for (segment in segments) {
            cursor = File(cursor, segment)
            if (Files.isSymbolicLink(cursor.toPath())) {
                throw SecurityException("Symbolic links are rejected: $cleanRelative")
            }
        }
        val canonicalTarget = cursor.canonicalFile
        val rootPath = canonicalRoot.path.trimEnd(File.separatorChar) + File.separatorChar
        if (canonicalTarget.path != canonicalRoot.path && !canonicalTarget.path.startsWith(rootPath)) {
            throw SecurityException("Path escapes vault root: $relativePath")
        }
        return cursor
    }

    fun readBytesSafely(vaultRoot: File, relativePath: String): ByteArray {
        val target = resolveSafeFile(vaultRoot, relativePath)
        if (!target.exists() || !target.isFile) {
            throw IOException("File does not exist: $relativePath")
        }
        return target.readBytes()
    }

    fun readTextSafely(vaultRoot: File, relativePath: String): String =
        readBytesSafely(vaultRoot, relativePath).toString(Charsets.UTF_8)

    fun writeBytesAtomically(target: File, bytes: ByteArray) {
        if (Files.isSymbolicLink(target.toPath())) {
            throw SecurityException("Refusing to overwrite symlink: ${target.name}")
        }
        val parent = target.parentFile ?: throw IOException("Target has no parent directory")
        if (!parent.exists() && !parent.mkdirs() && !parent.exists()) {
            throw IOException("Failed to create parent directory: ${parent.path}")
        }
        val tmp = File(parent, ".${target.name}.${UUID.randomUUID()}.tmp")
        try {
            tmp.outputStream().use { out ->
                out.write(bytes)
                out.flush()
                out.fd.sync()
            }
            try {
                Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
            } catch (_: Exception) {
                Files.move(tmp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } catch (t: Throwable) {
            tmp.delete()
            throw t
        }
    }

    fun writeTextAtomically(target: File, text: String) {
        writeBytesAtomically(target, text.toByteArray(Charsets.UTF_8))
    }

    fun readWithBackupRecovery(primary: File, pending: File, backup: File): String? {
        if (primary.exists()) {
            return primary.readText(Charsets.UTF_8)
        }
        if (backup.exists()) {
            return backup.readText(Charsets.UTF_8)
        }
        if (pending.exists()) {
            return pending.readText(Charsets.UTF_8)
        }
        return null
    }

    fun <T> readRecoverableJson(
        primary: File,
        pending: File,
        backup: File,
        parser: (String) -> T,
        emptyDefault: () -> T,
    ): T {
        if (!primary.exists() && !backup.exists() && !pending.exists()) {
            return emptyDefault()
        }
        val primaryError: Throwable? = if (primary.exists()) {
            try {
                return parser(primary.readText(Charsets.UTF_8))
            } catch (t: Throwable) {
                t
            }
        } else null

        if (backup.exists()) {
            try {
                return parser(backup.readText(Charsets.UTF_8))
            } catch (_: Throwable) {
                // Fall through to pending if primary was absent, else throw.
            }
        }
        if (primaryError == null && pending.exists()) {
            return parser(pending.readText(Charsets.UTF_8))
        }
        throw primaryError ?: IOException("Corrupt recoverable file: ${primary.name}")
    }

    fun <T> writeRecoverableJson(
        primary: File,
        pending: File,
        backup: File,
        serialized: String,
        validator: (String) -> T,
    ) {
        val parent = primary.parentFile ?: throw IOException("No parent directory")
        parent.mkdirs()
        writeTextAtomically(pending, serialized)
        validator(pending.readText(Charsets.UTF_8))
        if (primary.exists()) {
            val currentValid = runCatching { validator(primary.readText(Charsets.UTF_8)) }.isSuccess
            if (currentValid) {
                if (backup.exists()) backup.delete()
                Files.move(primary.toPath(), backup.toPath(), StandardCopyOption.REPLACE_EXISTING)
            } else {
                // Refuse to clobber a good backup when primary is corrupt.
                if (backup.exists()) {
                    validator(backup.readText(Charsets.UTF_8))
                }
                primary.delete()
            }
        }
        Files.move(pending.toPath(), primary.toPath(), StandardCopyOption.REPLACE_EXISTING)
    }
}
