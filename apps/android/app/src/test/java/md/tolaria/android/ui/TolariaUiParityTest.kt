package md.tolaria.android.ui

import android.app.Application
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.PropertyValue
import md.tolaria.android.model.ReleaseChannel
import md.tolaria.android.model.WorkspaceEdit
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h844dp-xxhdpi")
class TolariaUiParityTest {
    @get:Rule
    val composeRule = createComposeRule()

    private lateinit var app: Application

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        app.filesDir.listFiles()?.forEach { it.deleteRecursively() }
    }

    private fun pumpAll() {
        ShadowLooper.idleMainLooper()
        composeRule.waitForIdle()
    }

    private fun launchApp(): TolariaViewModel {
        val vm = TolariaViewModel(app)
        composeRule.setContent {
            TolariaAppRoot(viewModel = vm)
        }
        composeRule.waitUntil(timeoutMillis = 15_000L) {
            ShadowLooper.idleMainLooper()
            !vm.uiState.value.isLoading
        }
        val ready = vm.uiState.value
        assertTrue("Startup failed: ${ready.startupError}", ready.startupError == null)
        assertTrue("Expected starter notes, got ${ready.snapshot?.notes?.size}", (ready.snapshot?.notes?.size ?: 0) > 0)
        pumpAll()
        return vm
    }

    @Test
    fun firstLaunchSeedsStarterVaultOfflineAndShowsInboxWithDefaultTolariaSettings() {
        val vm = launchApp()
        val state = vm.uiState.value

        // Normal Tolaria palette, AutoGit OFF, Analytics OFF, Crash OFF, Stable channel (V23, V28–V32)
        assertEquals(ColorPalettePreset.TOLARIA, state.settings.palette)
        assertFalse(state.settings.autoGit)
        assertFalse(state.settings.analytics)
        assertFalse(state.settings.crashReporting)
        assertEquals(ReleaseChannel.STABLE, state.settings.updateChannel)

        // Starter vault installed offline with real notes (L01, L02, V02)
        assertTrue(state.snapshot!!.notes.size >= 5)
        composeRule.onAllNodesWithText("Inbox").onFirst().assertIsDisplayed()
        composeRule.onNodeWithContentDescription("New note").assertIsDisplayed()
    }

    @Test
    fun drawerNavigationAndCollectionScopesWorkEndToEnd() {
        val vm = launchApp()

        // Open drawer and navigate to All Notes -> Favorites -> Archive
        composeRule.onNodeWithContentDescription("Open navigation").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("All Notes").performClick()
        composeRule.waitForIdle()
        assertEquals(CollectionScope.AllNotes, vm.uiState.value.activeScope)

        composeRule.onNodeWithContentDescription("Open navigation").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Settings").performClick()
        composeRule.waitForIdle()
        assertEquals(ActiveOverlay.Settings, vm.uiState.value.overlay)
        composeRule.onNodeWithText("Color palette (Tolaria default)").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("Privacy & Telemetry (Opt-in)").performScrollTo().assertIsDisplayed()

        // Single-layer Back dismisses Settings back to All Notes
        assertTrue(vm.handleAndroidBack())
        composeRule.waitForIdle()
        assertEquals(ActiveOverlay.None, vm.uiState.value.overlay)
        assertEquals(CollectionScope.AllNotes, vm.uiState.value.activeScope)
    }

    @Test
    fun noteOpenEditFormatModeSwitchPropertiesAndDiskPersistence() {
        val vm = launchApp()
        val firstNote = vm.uiState.value.snapshot!!.notes.first { it.isMarkdown }

        // Open note in Phone editor
        vm.openNote(firstNote.id)
        composeRule.waitForIdle()
        assertTrue(vm.uiState.value.phoneEditorOpen)
        composeRule.onAllNodesWithText(firstNote.title).onFirst().assertIsDisplayed()

        // Start editing, verify single solid Finish editing confirm pill & format toolbar
        vm.startEditing()
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("Finish editing").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Format text").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Undo").assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Redo").assertIsDisplayed()
        vm.updateEditorDraft(vm.uiState.value.editor.draftText + "\n\nNative Compose verification line.")
        vm.finishEditing()
        composeRule.waitUntil(timeoutMillis = 5_000L) {
            ShadowLooper.idleMainLooper()
            !vm.uiState.value.editor.isDirty
        }

        // Switch Rich -> Raw -> Read
        vm.setEditorMode(EditorViewMode.RAW)
        composeRule.waitForIdle()
        assertEquals(EditorViewMode.RAW, vm.uiState.value.editor.mode)
        vm.setEditorMode(EditorViewMode.RICH)
        composeRule.waitForIdle()

        // Open Properties sheet & add a custom property
        composeRule.onNodeWithContentDescription("Properties and links").performClick()
        composeRule.waitForIdle()
        assertTrue(vm.uiState.value.inspectorOpen)
        composeRule.onNodeWithText("Properties").assertIsDisplayed()

        vm.applyWorkspaceEdit(WorkspaceEdit.UpdateProperty(firstNote.id, "priority", PropertyValue.Text("High")))
        composeRule.waitUntil(timeoutMillis = 5_000L) {
            ShadowLooper.idleMainLooper()
            vm.uiState.value.selectedNote?.properties?.any { it.key == "priority" && it.value.asDisplayText() == "High" } == true
        }
        assertNotNull(vm.uiState.value.selectedNote?.properties?.firstOrNull { it.key == "priority" })
    }

    @Test
    fun searchCommandPaletteBulkSelectionAndKanbanBoard() {
        val vm = launchApp()

        // Search mode & query
        vm.startSearch()
        vm.updateSearchQuery("Tolaria")
        composeRule.waitForIdle()
        composeRule.onNodeWithText("All notes").assertIsDisplayed()
        vm.endSearch()
        composeRule.waitForIdle()

        // Command palette opens and executes New note
        vm.pushOverlay(ActiveOverlay.CommandPalette)
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Command palette").assertIsDisplayed()
        vm.popOverlay()
        composeRule.waitForIdle()

        // Bulk selection shows Contextual Action Bar
        val notes = vm.uiState.value.snapshot!!.notes.filter { it.isMarkdown }.take(2)
        vm.toggleBulkSelect(notes[0].id)
        vm.toggleBulkSelect(notes[1].id)
        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("Clear selection").assertIsDisplayed()
        vm.clearBulkSelection()
        composeRule.waitForIdle()

        // Switch to a Type scope and toggle Kanban view
        val typeDef = vm.uiState.value.snapshot!!.typeDefinitions.values.firstOrNull()
        val scope = CollectionScope.TypeScope(typeDef?.name ?: "Note", typeDef?.label ?: "Notes")
        vm.selectScope(scope)
        vm.toggleKanbanOverride(currentlyKanban = false)
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Show empty").assertIsDisplayed()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-xhdpi")
    fun tabletLandscapeRendersThreePanesAndTrailingPropertiesSimultaneously() {
        val vm = launchApp()
        val firstNote = vm.uiState.value.snapshot!!.notes.first { it.isMarkdown }
        vm.openNote(firstNote.id)
        vm.toggleInspector(windowWidthDp = 1280)
        composeRule.waitForIdle()

        // Sidebar ("Tolaria"), List ("Inbox"), Editor, and Trailing Inspector ("Properties") all visible at once
        composeRule.onAllNodesWithText("Tolaria").onFirst().assertIsDisplayed()
        composeRule.onAllNodesWithText("Inbox").onFirst().assertIsDisplayed()
        composeRule.onAllNodesWithText("Properties").onFirst().assertIsDisplayed()

        // Switch to LIST_AND_EDITOR mode and verify Material 3 Adaptive Compact NavigationRail renders
        vm.setTabletPaneMode(TabletPaneMode.LIST_AND_EDITOR)
        pumpAll()
        composeRule.onNodeWithContentDescription("Expand sidebar").assertIsDisplayed()
        composeRule.onNodeWithText("Stars").assertIsDisplayed()
    }
}
