package md.tolaria.android.core

import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.core.storage.DiffLineKind
import md.tolaria.android.core.storage.MarkdownLineDiff
import md.tolaria.android.core.storage.TrashStore
import md.tolaria.android.core.storage.VaultExporter
import md.tolaria.android.model.Note
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.zip.ZipFile

class PrototypeBackendParityTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun trashStoreMovesRestoresCollisionSafelyAndPurgesOnDisk() {
        val vault = tempFolder.newFolder("vault")
        val mdFile = File(vault, "Work/launch.md").apply {
            parentFile?.mkdirs()
            writeText("---\ntype: Meeting\n---\n\n# Launch\n\nBody text.\n")
        }
        val note = Note(
            id = "Work/launch.md",
            path = "Work/launch.md",
            title = "Launch",
            type = "Meeting",
            rawContent = mdFile.readText(),
        )

        val trashed = TrashStore.moveToTrash(vault, note)
        assertNotNull(trashed)
        mdFile.delete()
        assertEquals(1, TrashStore.listTrashed(vault).size)
        assertTrue(TrashStore.readTrashedContent(vault, trashed!!)?.contains("Body text.") == true)

        // Restore with a colliding file already at Work/launch.md
        File(vault, "Work/launch.md").writeText("# Replacement")
        val restored = TrashStore.restore(vault, trashed.id)
        assertNotNull(restored)
        assertEquals("Work/launch (2).md", restored!!.second)
        assertTrue(File(vault, "Work/launch (2).md").readText().contains("Body text."))
        assertTrue(TrashStore.listTrashed(vault).isEmpty())

        // Trash again and permanently purge
        val second = TrashStore.moveToTrash(vault, note, contentOverride = "# Purge me")!!
        assertTrue(TrashStore.purge(vault, second.id))
        assertTrue(TrashStore.listTrashed(vault).isEmpty())
    }

    @Test
    fun vaultExporterCreatesCleanZipExcludingGitAndTrash() {
        val vault = tempFolder.newFolder("vault-export")
        File(vault, "hello.md").writeText("# Hello")
        File(vault, "Work/plan.md").apply { parentFile?.mkdirs(); writeText("# Plan") }
        File(vault, ".git/config").apply { parentFile?.mkdirs(); writeText("[core]") }
        File(vault, ".tolaria-trash/files/x.md").apply { parentFile?.mkdirs(); writeText("# Deleted") }

        val outDir = tempFolder.newFolder("out")
        val zip = VaultExporter.exportVaultToZip(vault, "Personal Vault", outDir)
        assertTrue(zip.isFile)

        ZipFile(zip).use { zf ->
            val names = zf.entries().asSequence().map { it.name }.toSet()
            assertTrue("hello.md" in names)
            assertTrue("Work/plan.md" in names)
            assertFalse(names.any { it.startsWith(".git/") })
            assertFalse(names.any { it.startsWith(".tolaria-trash/") })
        }
    }

    @Test
    fun taskExtractorAndProgressIgnoreFencedCodeBlocks() {
        val md = """---
type: Meeting
---

# Launch

- [x] Confirm room
- [ ] Invite team
```md
- [ ] Ignored inside fence
```
- [ ] Share notes
"""
        val tasks = TaskCheckboxEditor.extractTasks(md)
        assertEquals(3, tasks.size)
        assertEquals(1 to 3, TaskCheckboxEditor.progressFor(md))
        assertTrue(tasks[0].completed)
        assertFalse(tasks[1].completed)
    }

    @Test
    fun markdownLineDiffComputesUnchangedRemovedAndAddedLines() {
        val diff = MarkdownLineDiff.compare(
            beforeBody = "# Title\nOld line\nShared line",
            afterBody = "# Title\nNew line\nShared line",
        )
        assertTrue(diff.any { it.kind == DiffLineKind.REMOVED && it.text == "Old line" })
        assertTrue(diff.any { it.kind == DiffLineKind.ADDED && it.text == "New line" })
        assertTrue(diff.any { it.kind == DiffLineKind.UNCHANGED && it.text == "Shared line" })
    }
}
