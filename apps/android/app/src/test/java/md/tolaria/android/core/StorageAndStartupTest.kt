package md.tolaria.android.core

import md.tolaria.android.core.storage.AttachmentManager
import md.tolaria.android.core.storage.SafSourceNode
import md.tolaria.android.core.storage.SafVaultImporter
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.core.storage.SettingsStore
import md.tolaria.android.core.storage.StarterInstallOutcome
import md.tolaria.android.core.storage.StarterVaultInstaller
import md.tolaria.android.core.storage.SyncLedgerStore
import md.tolaria.android.core.storage.VaultCatalogStore
import md.tolaria.android.core.storage.VaultFileScanner
import md.tolaria.android.core.storage.WorkspaceSnapshotCache
import md.tolaria.android.core.storage.WriteRecoveryJournal
import md.tolaria.android.model.AppSettings
import md.tolaria.android.model.ManagedGitVault
import md.tolaria.android.model.ManagedLocalVault
import md.tolaria.android.model.ManagedVaultCatalog
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.SyncPhase
import md.tolaria.android.model.ThemeMode
import md.tolaria.android.model.VaultSyncState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.nio.file.Files

class StorageAndStartupTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    private fun realAssetLoader(): (String) -> ByteArray = { rel ->
        val candidates = listOf(
            File("src/main/assets/$rel"),
            File("app/src/main/assets/$rel"),
        )
        val found = candidates.firstOrNull { it.exists() }
            ?: error("Asset not found: $rel from ${File(".").absolutePath}")
        found.readBytes()
    }

    @Test
    fun starterVaultInstallsOfflineVerifiesChecksumsAndPreservesUserEdits() {
        val root = tempFolder.newFolder("app-files")
        val catalog = VaultCatalogStore(root)
        val installer = StarterVaultInstaller(root, catalog, realAssetLoader())

        val outcome = installer.prepareStarterVault()
        assertTrue("Expected Installed, got $outcome", outcome is StarterInstallOutcome.Installed)
        val vault = (outcome as StarterInstallOutcome.Installed).vault
        assertEquals("getting-started", vault.id)
        assertEquals("Getting Started", vault.label)

        catalog.registerLocalVault(vault, activate = true)
        val vaultDir = File(root, vault.directory)
        assertTrue(File(vaultDir, "get-familiar-with-tolaria.md").exists())
        assertTrue(File(vaultDir, "views/active-projects.yml").exists())
        assertTrue(File(vaultDir, "attachments").listFiles().orEmpty().isNotEmpty())

        // User edits a note; running prepare again must keep edits intact (L01, V02)
        val editedFile = File(vaultDir, "tolaria-principles.md")
        editedFile.appendText("\nMy custom offline note edit.\n")
        val second = installer.prepareStarterVault()
        assertTrue(second is StarterInstallOutcome.Installed)
        assertTrue(editedFile.readText().contains("My custom offline note edit."))

        // Scan starter vault and verify notes, types, views, and spreadsheet detection
        val scanner = VaultFileScanner(WriteRecoveryJournal(root))
        val snap = scanner.scan(vaultDir, catalog.read().activeSummary()!!)
        assertTrue(snap.notes.size >= 15)
        assertTrue(snap.views.isNotEmpty())
        assertTrue(snap.typeDefinitions.containsKey("Project"))
        assertTrue(snap.notes.any { it.isSpreadsheet })
    }

    @Test
    fun starterVaultDetectsInterruptedStagingAndSkipsWhenPriorCatalogExists() {
        val root = tempFolder.newFolder("app-recovery")
        val catalog = VaultCatalogStore(root)
        val installer = StarterVaultInstaller(root, catalog, realAssetLoader())

        // Unfinished staging without marker must require recovery (V03)
        File(root, ".tolaria-mobile-config/starter-vault-staging").mkdirs()
        assertTrue(installer.prepareStarterVault() is StarterInstallOutcome.RecoveryRequired)
        File(root, ".tolaria-mobile-config/starter-vault-staging").deleteRecursively()

        // Existing empty catalog must NOT reinstall starter vault (V03, L02)
        catalog.write(ManagedVaultCatalog())
        assertTrue(installer.prepareStarterVault() is StarterInstallOutcome.SkippedExistingCatalog)
    }

    @Test
    fun catalogRecoversFromBackupAndRejectsMultipleActiveOrDuplicates() {
        val root = tempFolder.newFolder("catalog-test")
        val store = VaultCatalogStore(root)
        val v1 = ManagedLocalVault("v1", "Personal", "Local Vaults/v1", "personal")
        store.registerLocalVault(v1, activate = true)

        val v2 = ManagedGitVault("v2", "Studio", "https://github.com/luca/studio", "studio")
        store.registerGitVault(v2, activate = true)

        // Corrupt primary; must recover backup seamlessly (V04)
        File(root, ".tolaria-mobile-config/git-vaults.json").writeText("{corrupt json")
        val recovered = store.read()
        assertEquals("v1", recovered.activeLocalId)

        // Reject multiple active vaults
        val multi = runCatching {
            store.validateCatalog(
                ManagedVaultCatalog(
                    vaults = listOf(v2),
                    activeId = "v2",
                    localVaults = listOf(v1),
                    activeLocalId = "v1",
                ),
            )
        }
        assertTrue(multi.isFailure)

        // Alias update & removal impact check (V07, V08)
        store.write(ManagedVaultCatalog(localVaults = listOf(v1), activeLocalId = "v1"))
        store.updateVaultAlias("v1", "my-notes")
        assertEquals("my-notes", store.read().localVaults.first().alias)

        val v1Dir = File(root, v1.directory).apply { mkdirs() }
        File(v1Dir, "hello.md").writeText("# Hello")
        val impact = store.assessRemovalImpact(store.read().activeSummary()!!)
        assertTrue(impact.ownsCopyOnDisk)
        assertTrue(impact.localOnlyWork)

        // Removing without deleteLocalCopy preserves files (L05, V08)
        store.removeVault("v1", deleteLocalCopy = false)
        assertTrue(File(v1Dir, "hello.md").exists())
        assertNull(store.read().activeSummary())
    }

    @Test
    fun safImportCopiesIntoManagedDirectoryExcludesGitAndCleansUpOnFailure() {
        val root = tempFolder.newFolder("saf-test")
        val catalog = VaultCatalogStore(root)
        val importer = SafVaultImporter(root, catalog) { "local-test-import" }

        val node = fakeDir(
            "Field Notes",
            listOf(
                fakeFile("over-the-pass.md", "# Over the pass\n".toByteArray()),
                fakeFile(".DS_Store", byteArrayOf(1, 2, 3)),
                fakeDir(".git", listOf(fakeFile("HEAD", "ref: refs/heads/main".toByteArray()))),
                fakeDir("Travel", listOf(fakeFile("alps.md", "# Alps\n".toByteArray()))),
            ),
        )
        val imported = importer.importFromNode(node, "Field Notes")
        assertEquals("local-test-import", imported.id)
        assertEquals("Field Notes", imported.label)
        val dest = File(root, imported.directory)
        assertTrue(File(dest, "over-the-pass.md").exists())
        assertTrue(File(dest, "Travel/alps.md").exists())
        assertFalse(File(dest, ".git").exists())
        assertFalse(File(dest, ".DS_Store").exists())

        // Failure mid-copy cleans up partial destination (V09)
        val failingImporter = SafVaultImporter(root, catalog) { "local-partial-fail" }
        val failingNode = fakeDir(
            "Broken",
            listOf(
                fakeFile("first.md", "ok".toByteArray()),
                object : SafSourceNode {
                    override val name = "boom.md"
                    override val isDirectory = false
                    override fun children() = emptyList<SafSourceNode>()
                    override fun readBytes(): ByteArray = throw IOException("Provider disconnected")
                },
            ),
        )
        assertTrue(runCatching { failingImporter.importFromNode(failingNode, "Broken") }.isFailure)
        assertFalse(File(root, "Local Vaults/local-partial-fail").exists())
    }

    @Test
    fun writeRecoveryJournalReplaysAcceptsCompletedPreservesConflictAndRejectsSymlink() {
        val root = tempFolder.newFolder("journal-test")
        val vault = File(root, "Local Vaults/v1").apply { mkdirs() }
        val journal = WriteRecoveryJournal(root)
        val note = File(vault, "note.md").apply { writeText("v1") }

        // 1. Interrupted before atomic replace -> replay restores intended v2 (R06, V11)
        runCatching {
            journal.writeTextDurably(vault, "note.md", "v2") { throw RuntimeException("Simulated crash") }
        }
        assertEquals("v1", note.readText())
        val outcome1 = journal.recover(vault)
        assertEquals(1, outcome1.replayedCount)
        assertEquals("v2", note.readText())

        // 2. External write modified file after crash -> preserve BOTH versions without loss (R06)
        runCatching {
            journal.writeTextDurably(vault, "note.md", "v3-app") { throw RuntimeException("Simulated crash") }
        }
        note.writeText("v3-external")
        val outcome2 = journal.recover(vault)
        assertEquals(listOf("note.md"), outcome2.conflictPreservedPaths)
        assertEquals("v3-external", note.readText())
        assertEquals("v3-app", File(vault, "note (recovered).md").readText())

        // 3. Reject symlinks cleanly
        val outside = tempFolder.newFile("outside-secret.txt").apply { writeText("secret") }
        val symlink = File(vault, "escape.md")
        Files.createSymbolicLink(symlink.toPath(), outside.toPath())
        assertTrue(runCatching { SafeAtomicFileStore.resolveSafeFile(vault, "escape.md") }.isFailure)
    }

    @Test
    fun settingsSyncLedgerAndSnapshotCachePersistSafely() {
        val root = tempFolder.newFolder("settings-test")
        val settingsStore = SettingsStore(root)
        val defaults = settingsStore.read()
        assertFalse(defaults.autoGit)
        assertFalse(defaults.analytics)
        assertFalse(defaults.crashReporting)
        assertEquals(ThemeMode.SYSTEM, defaults.theme)
        assertEquals(ReleaseChannel.STABLE, defaults.updateChannel)
        assertEquals(1.2, defaults.uiScale, 0.001)

        // Legacy uiScale 1.0 parses cleanly to fixed 1.2 (L52, V28)
        File(root, ".tolaria-mobile-config").mkdirs()
        File(root, ".tolaria-mobile-config/settings.json").writeText(
            """{"autoGit":true,"analytics":false,"crashReporting":false,"theme":"dark","uiScale":1.0,"updateChannel":"alpha"}""",
        )
        val parsed = settingsStore.read()
        assertEquals(ThemeMode.DARK, parsed.theme)
        assertEquals(ReleaseChannel.ALPHA, parsed.updateChannel)
        assertEquals(1.2, parsed.uiScale, 0.001)

        // Corrupt settings recover to safe defaults (automation & telemetry OFF)
        File(root, ".tolaria-mobile-config/settings.json").writeText("{bad")
        val safeFallback = settingsStore.read()
        assertFalse(safeFallback.autoGit)
        assertFalse(safeFallback.analytics)

        // Sync ledger revisioned pending paths & interrupted phase recovery (V22)
        val ledger = SyncLedgerStore(root)
        ledger.load()
        val r1 = ledger.markPathsPending("v1", listOf("a.md"))
        val captured = r1.pendingPaths
        ledger.markPathsPending("v1", listOf("a.md")) // Newer edit while syncing
        ledger.updatePhase("v1", SyncPhase.PUSH)
        val reloaded = SyncLedgerStore(root).also { it.load() }
        assertNull(reloaded.get("v1").phase)
        assertEquals(VaultSyncState.PENDING, reloaded.get("v1").status)
        val afterAck = reloaded.acknowledgeSynced("v1", captured, "abcdef12")
        assertTrue("Newer revision of a.md must remain pending", afterAck.pendingPaths.containsKey("a.md"))

        // Attachment import & traversal rejection (E16, E17)
        val vault = File(root, "Local Vaults/v1").apply { mkdirs() }
        val imp = AttachmentManager.importBytes(vault, "my photo.png", byteArrayOf(1, 2, 3), "image/png", timestampMs = 1000L)
        assertTrue(imp.isImage)
        assertTrue(imp.markdownInsertion.startsWith("!["))
        assertNotNull(AttachmentManager.resolveLocalAttachment(vault, "<${imp.relativePath}>"))
        assertNull(AttachmentManager.resolveLocalAttachment(vault, "../../etc/passwd"))

        // Snapshot cache keeps preview read-only (V05)
        val cache = WorkspaceSnapshotCache(root)
        val scanner = VaultFileScanner()
        File(vault, "test.md").writeText("# Cached Note\nHello")
        val summary = md.tolaria.android.model.VaultSummary("v1", "V1", "v1", false, "Local Vaults/v1", true)
        val live = scanner.scan(vault, summary)
        cache.save(live)
        val preview = cache.loadPreview("v1")!!
        assertTrue(preview.source.isCachedPreview)
        assertNull(preview.notes.first().rawContent)
    }

    private fun fakeFile(name: String, bytes: ByteArray) = object : SafSourceNode {
        override val name = name
        override val isDirectory = false
        override fun children() = emptyList<SafSourceNode>()
        override fun readBytes() = bytes
    }

    private fun fakeDir(name: String, kids: List<SafSourceNode>) = object : SafSourceNode {
        override val name = name
        override val isDirectory = true
        override fun children() = kids
        override fun readBytes() = ByteArray(0)
    }
}
