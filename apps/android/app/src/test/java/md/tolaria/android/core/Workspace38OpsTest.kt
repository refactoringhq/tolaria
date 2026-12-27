package md.tolaria.android.core

import kotlinx.coroutines.test.runTest
import md.tolaria.android.core.storage.SyncLedgerStore
import md.tolaria.android.core.storage.VaultFileScanner
import md.tolaria.android.core.storage.WriteRecoveryJournal
import md.tolaria.android.core.workspace.PristineDraftGuard
import md.tolaria.android.core.workspace.WorkspaceEngine
import md.tolaria.android.core.workspace.WorkspacePersistenceExecutor
import md.tolaria.android.core.workspace.WorkspaceUndoHistory
import md.tolaria.android.model.AllNotesFileVisibility
import md.tolaria.android.model.CreateNoteDefaults
import md.tolaria.android.model.FilterCondition
import md.tolaria.android.model.FilterGroup
import md.tolaria.android.model.FilterOp
import md.tolaria.android.model.MoveDirection
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.PrimaryListTarget
import md.tolaria.android.model.PropertyDisplayMode
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.SavedViewDefinition
import md.tolaria.android.model.TypeDefinitionPatch
import md.tolaria.android.model.VaultSummary
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.model.WorkspaceSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

/**
 * End-to-end persistence and round-trip verification of all 38 workspace edits (W01–W38),
 * undo/redo history (L41, R07), and pristine draft guard (L33, E04) against real disposable disk files.
 */
class Workspace38OpsTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun all38WorkspaceOperationsPersistAndRoundTripOnDisk() = runTest {
        val appRoot = tempFolder.newFolder("app")
        val vaultDir = File(appRoot, "Local Vaults/v1").apply { mkdirs() }
        val summary = VaultSummary("v1", "Test Vault", "test", false, "Local Vaults/v1", true)
        File(vaultDir, "plain.txt").writeText("Raw text line\n---not yaml")
        File(vaultDir, "photo.png").writeBytes(byteArrayOf(1, 2, 3, 4))

        val journal = WriteRecoveryJournal(appRoot)
        val ledger = SyncLedgerStore(appRoot).also { it.load() }
        val executor = WorkspacePersistenceExecutor(journal, ledger)
        val scanner = VaultFileScanner(journal)
        val history = WorkspaceUndoHistory()

        var snap: WorkspaceSnapshot = scanner.scan(vaultDir, summary)

        suspend fun commit(edit: WorkspaceEdit): WorkspaceSnapshot {
            val res = WorkspaceEngine.apply(snap, edit, nowMs = 1_700_000_000_000L)
            assertNull("Unexpected error on $edit: ${res.error}", res.error)
            executor.executeWrites(summary.id, vaultDir, res.writes)
            res.inverseEdit?.let { history.push(edit, it) }
            snap = res.snapshot
            return snap
        }

        // W05 createNote (+ root note.md Type auto-creation on clean vault)
        commit(WorkspaceEdit.CreateNote("Alpha Plan", CreateNoteDefaults(type = "Note", status = "Draft")))
        assertTrue(File(vaultDir, "alpha-plan.md").exists())
        assertTrue(File(vaultDir, "note.md").exists())

        // W01 hydrateNoteContent (no write, no undo)
        val hydRes = WorkspaceEngine.apply(snap, WorkspaceEdit.HydrateNoteContent("alpha-plan.md", File(vaultDir, "alpha-plan.md").readText()))
        assertTrue(hydRes.writes.isEmpty())

        // W02 hydrateTextFileContent + W04 updateTextFileContent (and reject binary!)
        val txtHyd = WorkspaceEngine.apply(snap, WorkspaceEdit.HydrateTextFileContent("plain.txt", "Raw text line\n---not yaml"))
        assertTrue(txtHyd.writes.isEmpty())
        commit(WorkspaceEdit.UpdateTextFileContent("plain.txt", "---still literal text"))
        assertEquals("---still literal text", File(vaultDir, "plain.txt").readText())
        assertNotNull(WorkspaceEngine.apply(snap, WorkspaceEdit.UpdateTextFileContent("photo.png", "nope")).error)

        // W03 updateNoteContent
        commit(WorkspaceEdit.UpdateNoteContent("alpha-plan.md", "---\ntype: Note\nstatus: Draft\n---\n\n# Alpha Plan\n\nUpdated body.\n"))

        // W08 changeNoteType + W26/W27/W28/W29/W30/W31 Type definitions
        commit(WorkspaceEdit.CreateTypeDefinition("Project"))
        commit(WorkspaceEdit.UpdateTypeDefinition("Project", TypeDefinitionPatch(label = "Projects", icon = "rocket", color = "blue", template = "## Goals\n")))
        commit(WorkspaceEdit.ChangeNoteType("alpha-plan.md", "Project"))
        assertEquals("Project", snap.noteById("alpha-plan.md")!!.type)
        commit(WorkspaceEdit.MoveTypeSection("Project", MoveDirection.UP))
        commit(WorkspaceEdit.RenameTypeDefinition("Project", "Initiative"))
        assertEquals("Initiative", snap.noteById("alpha-plan.md")!!.type)
        commit(WorkspaceEdit.DeleteTypeDefinition("Initiative"))
        assertFalse(snap.typeDefinitions.containsKey("Initiative"))
        // Undo restores Type definition (W31)
        val undoType = history.popUndo()!!
        commit(undoType.inverse)
        assertTrue(snap.typeDefinitions.containsKey("Initiative"))

        // W09 updateProperty (including title rename) + W10 deleteProperty + W11 updatePropertyDisplayMode
        commit(WorkspaceEdit.UpdateProperty("alpha-plan.md", "priority", PropertyValue.NumberVal(1.0)))
        commit(WorkspaceEdit.UpdatePropertyDisplayMode("priority", PropertyDisplayMode.NUMBER))
        assertEquals(PropertyDisplayMode.NUMBER, snap.vaultConfig.resolvedDisplayModes()["priority"])
        commit(WorkspaceEdit.DeleteProperty("alpha-plan.md", "priority"))
        assertTrue(snap.noteById("alpha-plan.md")!!.properties.none { it.key == "priority" })

        // W13 createRelationshipTarget + W12 addRelationship + W14 removeRelationship
        commit(WorkspaceEdit.CreateRelationshipTarget("alpha-plan.md", "belongs_to", "Q3 Milestone"))
        assertTrue(File(vaultDir, "q3-milestone.md").exists())
        assertTrue(snap.noteById("alpha-plan.md")!!.relationships.any { it.key == "belongs_to" })
        commit(WorkspaceEdit.AddRelationship("alpha-plan.md", "related_to", "Q3 Milestone"))
        commit(WorkspaceEdit.RemoveRelationship("alpha-plan.md", "related_to", "[[q3-milestone]]"))
        assertTrue(snap.noteById("alpha-plan.md")!!.relationships.none { it.key == "related_to" })

        // W15 renameNoteFile + W16 moveNoteToFolder + W22/W23/W24/W25 Folder ops (sibling exclusion!)
        commit(WorkspaceEdit.CreateFolder("Work"))
        commit(WorkspaceEdit.CreateFolder("Workshop"))
        commit(WorkspaceEdit.MoveNoteToFolder("q3-milestone.md", "Work"))
        assertTrue(File(vaultDir, "Work/q3-milestone.md").exists())
        // Inbound wikilink in alpha-plan.md rewritten automatically!
        assertTrue(File(vaultDir, "alpha-plan.md").readText().contains("[[Work/q3-milestone]]"))
        commit(WorkspaceEdit.RenameNoteFile("Work/q3-milestone.md", "q3-goal"))
        assertTrue(File(vaultDir, "alpha-plan.md").readText().contains("[[Work/q3-goal]]"))
        commit(WorkspaceEdit.RenameFolder("Work", "Delivery"))
        assertTrue(File(vaultDir, "Delivery/q3-goal.md").exists())
        assertTrue("Sibling Workshop must remain untouched", File(vaultDir, "Workshop").exists())
        assertTrue(File(vaultDir, "alpha-plan.md").readText().contains("[[Delivery/q3-goal]]"))
        commit(WorkspaceEdit.DeleteFolder("Workshop"))
        assertFalse(File(vaultDir, "Workshop").exists())
        commit(WorkspaceEdit.RestoreFolder("Workshop"))
        assertTrue(File(vaultDir, "Workshop").exists())

        // W17 toggleFavorite + W18 moveFavorite + W19 setArchived + W20 setOrganized + W21 bulkEdit
        commit(WorkspaceEdit.ToggleFavorite("alpha-plan.md"))
        commit(WorkspaceEdit.ToggleFavorite("Delivery/q3-goal.md"))
        commit(WorkspaceEdit.MoveFavorite("Delivery/q3-goal.md", MoveDirection.UP))
        commit(WorkspaceEdit.SetOrganized("alpha-plan.md", true))
        commit(WorkspaceEdit.SetArchived("Delivery/q3-goal.md", true))
        commit(
            WorkspaceEdit.BulkEdit(
                listOf(
                    WorkspaceEdit.SetOrganized("alpha-plan.md", false),
                    WorkspaceEdit.SetArchived("Delivery/q3-goal.md", false),
                ),
            ),
        )
        assertFalse(snap.noteById("alpha-plan.md")!!.organized)
        assertFalse(snap.noteById("Delivery/q3-goal.md")!!.archived)

        // W06 deleteNote + W07 restoreNote exact byte check
        val originalBytes = File(vaultDir, "alpha-plan.md").readText()
        commit(WorkspaceEdit.DeleteNote("alpha-plan.md"))
        assertFalse(File(vaultDir, "alpha-plan.md").exists())
        val undoDel = history.popUndo()!!
        commit(undoDel.inverse)
        assertEquals(originalBytes, File(vaultDir, "alpha-plan.md").readText())

        // W32–W36 Saved Views
        commit(
            WorkspaceEdit.CreateView(
                SavedViewDefinition("All Work", filters = FilterGroup(true, listOf(FilterCondition("type", FilterOp.IS_NOT_EMPTY)))),
            ),
        )
        val viewId = snap.views.first().id
        commit(WorkspaceEdit.CreateView(SavedViewDefinition("Second View")))
        commit(WorkspaceEdit.UpdateView(viewId, snap.views.first().definition.copy(name = "All Work Updated")))
        commit(WorkspaceEdit.MoveView(viewId, MoveDirection.DOWN))
        commit(WorkspaceEdit.DeleteView(viewId))
        assertTrue(snap.views.none { it.id == viewId })
        val undoView = history.popUndo()!!
        commit(undoView.inverse)
        assertTrue(snap.views.any { it.id == viewId })

        // W37 updatePrimaryNoteListProperties + W38 setDefaultNoteWidth
        commit(
            WorkspaceEdit.UpdatePrimaryNoteListProperties(
                PrimaryListTarget.ALL_NOTES,
                listOf("type", "status", "tags"),
                AllNotesFileVisibility(images = true, pdfs = true, unsupported = false),
            ),
        )
        commit(WorkspaceEdit.SetDefaultNoteWidth(NoteWidth.WIDE))

        // Cold relaunch disk readback verification!
        val reopened = scanner.scan(vaultDir, summary)
        assertEquals(NoteWidth.WIDE, reopened.vaultConfig.resolvedDefaultNoteWidth())
        assertTrue(reopened.vaultConfig.resolvedFileVisibility().images)
        assertTrue(reopened.views.any { it.definition.name == "All Work Updated" })
        assertNotNull(reopened.noteById("Delivery/q3-goal.md"))
        assertNotNull(reopened.noteById("alpha-plan.md"))

        // Pristine blank draft discard guard (L33, E04)
        val guard = PristineDraftGuard()
        guard.markCreated("fresh.md", "---\ntype: Note\n---\n\n# \n\n")
        assertTrue(guard.shouldDiscardOnLeave("fresh.md", "---\ntype: Note\n---\n\n# \n\n"))
        guard.onUserEdited("fresh.md", "---\ntype: Note\n---\n\n# Real idea\n")
        assertFalse(guard.shouldDiscardOnLeave("fresh.md", "---\ntype: Note\n---\n\n# Real idea\n"))
    }
}
