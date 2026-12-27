package md.tolaria.android.core.storage

import android.content.Context
import android.net.Uri
import androidx.documentfile.provider.DocumentFile
import md.tolaria.android.model.ManagedLocalVault
import java.io.File
import java.io.IOException
import java.util.UUID

interface SafSourceNode {
    val name: String
    val isDirectory: Boolean
    fun children(): List<SafSourceNode>
    fun readBytes(): ByteArray
}

/**
 * Android Storage Access Framework (`content://`) copy-in importer (TOL-624, V09).
 * Copies a picked folder tree into a unique managed local directory under `Local Vaults/local-<uuid>`,
 * preserves the picked display name, leaves the source untouched, skips excluded VCS/build folders,
 * and cleans up partial copies on failure or cancellation.
 */
class SafVaultImporter(
    private val appFilesRoot: File,
    private val catalogStore: VaultCatalogStore,
    private val idGenerator: () -> String = { "local-${UUID.randomUUID().toString().lowercase()}" },
) {
    private val excludedDirs = setOf(".git", "node_modules")
    private val excludedFiles = setOf(".DS_Store")

    fun importFromTreeUri(context: Context, treeUri: Uri): ManagedLocalVault {
        require(treeUri.scheme == "content") { "workspaceImportInvalidUri" }
        val rootDoc = DocumentFile.fromTreeUri(context, treeUri)
            ?: throw IOException("Unable to open selected folder")
        val displayName = rootDoc.name?.trim()?.ifEmpty { null } ?: fallbackLabel(treeUri.toString())
        val node = DocumentFileNode(context, rootDoc, displayName)
        return importFromNode(node, displayName)
    }

    fun importFromNode(
        rootNode: SafSourceNode,
        displayName: String,
        isCancelled: () -> Boolean = { false },
    ): ManagedLocalVault {
        val vaultId = idGenerator()
        require(VaultCatalogStore.isValidVaultId(vaultId)) { "Invalid generated vault ID" }
        val relativeDir = "Local Vaults/$vaultId"
        val destination = File(appFilesRoot, relativeDir)
        destination.parentFile?.mkdirs()
        if (!destination.mkdirs() && !destination.exists()) {
            throw IOException("Failed to create managed destination directory")
        }

        try {
            copyRecursive(rootNode, destination, destination, isCancelled)
        } catch (t: Throwable) {
            runCatching { destination.deleteRecursively() }
            throw t
        }

        val cleanLabel = displayName.trim().ifEmpty { "Imported Vault" }
        val vault = ManagedLocalVault(
            id = vaultId,
            label = cleanLabel,
            directory = relativeDir,
            alias = VaultCatalogStore.slugifyAlias(cleanLabel).ifEmpty { vaultId },
        )
        try {
            catalogStore.registerLocalVault(vault, activate = true)
        } catch (t: Throwable) {
            runCatching { destination.deleteRecursively() }
            throw t
        }
        return vault
    }

    private fun copyRecursive(
        node: SafSourceNode,
        vaultRoot: File,
        currentDir: File,
        isCancelled: () -> Boolean,
    ) {
        if (isCancelled()) throw InterruptedException("Import cancelled")
        for (child in node.children()) {
            if (isCancelled()) throw InterruptedException("Import cancelled")
            val safeName = child.name.trim()
            if (safeName.isEmpty() || safeName == "." || safeName == ".." || safeName.contains('/') || safeName.contains('\\')) {
                continue
            }
            if (child.isDirectory) {
                if (safeName in excludedDirs) continue
                val subDir = File(currentDir, safeName)
                subDir.mkdirs()
                copyRecursive(child, vaultRoot, subDir, isCancelled)
            } else {
                if (safeName in excludedFiles) continue
                val relPath = currentDir.relativeTo(vaultRoot).path
                    .replace('\\', '/')
                    .let { if (it.isEmpty()) safeName else "$it/$safeName" }
                val target = SafeAtomicFileStore.resolveSafeFile(vaultRoot, relPath)
                SafeAtomicFileStore.writeBytesAtomically(target, child.readBytes())
            }
        }
    }

    private fun fallbackLabel(uriText: String): String {
        val raw = uriText.trimEnd('/').substringAfterLast('/').substringAfterLast(':')
        return runCatching { java.net.URLDecoder.decode(raw, "UTF-8") }.getOrDefault(raw)
            .ifBlank { "Tolaria Vault" }
    }

    private class DocumentFileNode(
        private val context: Context,
        private val doc: DocumentFile,
        override val name: String,
    ) : SafSourceNode {
        override val isDirectory: Boolean get() = doc.isDirectory
        override fun children(): List<SafSourceNode> =
            doc.listFiles().mapNotNull { child ->
                val childName = child.name ?: return@mapNotNull null
                DocumentFileNode(context, child, childName)
            }

        override fun readBytes(): ByteArray =
            context.contentResolver.openInputStream(doc.uri)?.use { it.readBytes() }
                ?: throw IOException("Failed to read SAF document: $name")
    }
}
