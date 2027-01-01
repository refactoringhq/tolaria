package md.tolaria.android.ui

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ThemeMode
import md.tolaria.android.state.ActiveOverlay
import md.tolaria.android.state.EditorViewMode
import md.tolaria.android.state.TabletPaneMode
import md.tolaria.android.state.TolariaViewModel
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowLooper
import java.io.File
import java.io.FileOutputStream

/**
 * Renders real Jetpack Compose UI screenshots using Robolectric Native Graphics (Android Skia)
 * across Phone (412x844dp) and Tablet Landscape (1280x800dp) in normal Tolaria Light & Dark colors
 * for visual QA against the interactive Android prototype in refactoringhq/tolaria-ui (public/prototypes/android.html).
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h844dp-xhdpi")
class TolariaVisualScreenshotTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    private lateinit var app: Application
    private val outDir: File by lazy {
        File("/home/deploy/t3-repos/tolaria/apps/android/build/qa-screenshots").apply { mkdirs() }
    }

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        app.filesDir.listFiles()?.forEach { it.deleteRecursively() }
    }

    private fun launchReady(theme: ThemeMode = ThemeMode.LIGHT): TolariaViewModel {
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
        assertTrue("Expected starter notes", (ready.snapshot?.notes?.size ?: 0) > 0)
        vm.setThemeMode(theme)
        vm.setPalette(ColorPalettePreset.TOLARIA)
        settle()
        return vm
    }

    private fun settle() {
        ShadowLooper.idleMainLooper()
        composeRule.waitForIdle()
        composeRule.mainClock.advanceTimeBy(350L)
        ShadowLooper.idleMainLooper()
        composeRule.waitForIdle()
    }

    private fun savePng(filename: String) {
        settle()
        var bitmap: Bitmap? = null
        composeRule.runOnUiThread {
            val root: View = composeRule.activity.window.decorView
            val w = root.width.coerceAtLeast(1)
            val h = root.height.coerceAtLeast(1)
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            root.draw(canvas)

            // Composite any active Dialog / ModalBottomSheet windows attached to WindowManagerGlobal
            runCatching {
                val wmgClass = Class.forName("android.view.WindowManagerGlobal")
                val wmg = wmgClass.getMethod("getInstance").invoke(null)
                val viewsField = wmgClass.getDeclaredField("mViews").apply { isAccessible = true }
                @Suppress("UNCHECKED_CAST")
                val views = viewsField.get(wmg) as? List<View> ?: emptyList()
                for (v in views) {
                    if (v !== root && v.visibility == View.VISIBLE && v.width > 0 && v.height > 0) {
                        canvas.save()
                        val loc = IntArray(2)
                        v.getLocationOnScreen(loc)
                        canvas.translate(loc[0].toFloat(), loc[1].toFloat())
                        v.draw(canvas)
                        canvas.restore()
                    }
                }
            }
            bitmap = bmp
        }
        val rendered = requireNotNull(bitmap)
        val dest = File(outDir, filename)
        FileOutputStream(dest).use { fos ->
            rendered.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        rendered.recycle()
        assertTrue("Screenshot $filename should be non-empty", dest.exists() && dest.length() > 2_000L)
    }

    @Test
    fun capturePhoneLightAndDarkScreens() {
        val vm = launchReady(ThemeMode.LIGHT)

        // 1. Phone Light — All Notes & Inbox (Normal Tolaria Light colors)
        vm.selectScope(CollectionScope.AllNotes)
        savePng("01-phone-light-all-notes.png")

        vm.selectScope(CollectionScope.Inbox)
        savePng("01b-phone-light-inbox.png")

        // 2. Phone Dark — All Notes (Normal Tolaria Dark colors)
        vm.setThemeMode(ThemeMode.DARK)
        vm.selectScope(CollectionScope.AllNotes)
        savePng("02-phone-dark-all-notes.png")

        // Back to Light for remaining captures
        vm.setThemeMode(ThemeMode.LIGHT)

        // 3. Phone Light — Navigation Drawer open
        vm.setDrawerOpen(true)
        savePng("03-phone-light-drawer.png")
        vm.setDrawerOpen(false)

        // 4. Phone Light — Note Editor Rich Mode
        val targetNote = vm.uiState.value.snapshot!!.notes.firstOrNull {
            it.title.contains("Tolaria", ignoreCase = true) || it.title.contains("Welcome", ignoreCase = true)
        } ?: vm.uiState.value.snapshot!!.notes.first { it.isMarkdown }
        vm.openNote(targetNote.id)
        savePng("04-phone-light-editor-rich.png")

        // 5. Phone Light — Active Rich Editor + Floating Toolbar + Format Tray
        vm.startEditing()
        vm.setToolbarTray("format")
        savePng("05-phone-light-editor-toolbar.png")
        vm.finishEditing()

        // 6. Phone Light — Raw Markdown Syntax Highlighted Editor
        vm.setEditorMode(EditorViewMode.RAW)
        savePng("06-phone-light-editor-raw.png")
        vm.setEditorMode(EditorViewMode.RICH)

        // 7. Phone Light — Properties Bottom Sheet
        vm.toggleInspector(windowWidthDp = 412)
        savePng("07-phone-light-properties.png")
        vm.toggleInspector(windowWidthDp = 412)

        // 8. Phone Light — Kanban Board
        vm.closePhoneEditorToList()
        val typeName = vm.uiState.value.snapshot!!.typeDefinitions.keys.firstOrNull() ?: "Note"
        vm.selectScope(CollectionScope.TypeScope(typeName, "${typeName}s"))
        vm.toggleKanbanOverride(currentlyKanban = false)
        savePng("08-phone-light-kanban.png")

        // 9. Phone Light — Settings Screen (Appearance swatches & segmented controls + scrolled Editor live preview)
        vm.pushOverlay(ActiveOverlay.Settings)
        savePng("09-phone-light-settings.png")
        composeRule.onNodeWithText("LIVE PREVIEW").performScrollTo()
        savePng("09c-phone-light-settings-editor.png")
        vm.popOverlay()

        // 10. Phone Light — Command Palette (grouped with icons)
        vm.pushOverlay(ActiveOverlay.CommandPalette)
        savePng("09b-phone-light-command-palette.png")
        vm.popOverlay()

        // 11. Phone Light — Active Search with blue filter chips & live match highlights
        vm.selectScope(CollectionScope.AllNotes)
        vm.startSearch()
        vm.updateSearchQuery("Tolaria")
        savePng("18-phone-light-search-highlight.png")
        vm.endSearch()

        // 12. Phone Light — Vault Switcher bottom sheet
        vm.pushOverlay(ActiveOverlay.VaultSwitcher)
        savePng("19-phone-light-vault-switcher.png")
        vm.popOverlay()

        // 13. Phone Light — Dynamic Customize List bottom sheet
        vm.pushOverlay(ActiveOverlay.CustomizeList)
        savePng("21-phone-light-customize-list.png")
        vm.popOverlay()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-mdpi")
    fun captureTabletLightAndDarkThreePane() {
        val vm = launchReady(ThemeMode.LIGHT)
        vm.selectScope(CollectionScope.AllNotes)
        val targetNote = vm.uiState.value.snapshot!!.notes.firstOrNull {
            it.title.contains("Tolaria", ignoreCase = true)
        } ?: vm.uiState.value.snapshot!!.notes.first { it.isMarkdown }
        vm.openNote(targetNote.id)
        vm.toggleInspector(windowWidthDp = 1280)
        savePng("10-tablet-light-3pane.png")

        vm.setThemeMode(ThemeMode.DARK)
        savePng("11-tablet-dark-3pane.png")
    }

    @Test
    fun capturePrototypeComparisonPersonalVaultPhone() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)

        // Exact prototype journey: Personal -> Inbox -> Launch meeting (Phone Light & Dark)
        savePng("12-proto-phone-light-inbox.png")

        vm.setThemeMode(ThemeMode.DARK)
        savePng("13-proto-phone-dark-inbox.png")
        vm.setThemeMode(ThemeMode.LIGHT)

        // Open Launch meeting in Rich View (top-bar title hidden until scrolled, rich meta pill + tasks + wikilinks)
        vm.openNote("launch-meeting.md")
        savePng("14-proto-phone-light-launch-meeting-view.png")

        // Active Rich Editing (live styled H1/H2/bold/blue wikilinks, single solid blue check pill, floating toolbar)
        vm.startEditing()
        vm.setToolbarTray("format")
        savePng("15-proto-phone-light-launch-meeting-edit.png")
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-mdpi")
    fun capturePrototypeComparisonPersonalVaultTablet() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)
        vm.openNote("launch-meeting.md")
        vm.toggleInspector(windowWidthDp = 1280)
        savePng("16-proto-tablet-light-3pane.png")

        vm.setThemeMode(ThemeMode.DARK)
        savePng("17-proto-tablet-dark-3pane.png")

        // Tablet Compact NavigationRail (LIST_AND_EDITOR mode) in Light mode
        vm.setThemeMode(ThemeMode.LIGHT)
        vm.toggleInspector(windowWidthDp = 1280)
        vm.setTabletPaneMode(TabletPaneMode.LIST_AND_EDITOR)
        savePng("20-tablet-light-nav-rail.png")
    }

    private fun launchPrototypeSampleVault(theme: ThemeMode): TolariaViewModel {
        val now = System.currentTimeMillis()
        val vaultDir = File(app.filesDir, "Local Vaults/personal").apply { mkdirs() }
        fun writeNote(filename: String, content: String, ageMs: Long) {
            val f = File(vaultDir, filename)
            f.writeText(content)
            f.setLastModified(now - ageMs)
        }
        writeNote(
            "type-meeting.md",
            "---\ntype: Type\n_icon: calendar\n_color: orange\n_sidebar_label: Meetings\n---\n\n# Meeting\n",
            86_400_000L * 10,
        )
        writeNote(
            "type-project.md",
            "---\ntype: Type\n_icon: rocket\n_color: blue\n_sidebar_label: Projects\n---\n\n# Project\n",
            86_400_000L * 10,
        )
        writeNote(
            "type-essay.md",
            "---\ntype: Type\n_icon: book-open\n_color: purple\n_sidebar_label: Essays\n---\n\n# Essay\n",
            86_400_000L * 10,
        )
        writeNote(
            "type-place.md",
            "---\ntype: Type\n_icon: map-pin\n_color: green\n_sidebar_label: Places\n---\n\n# Place\n",
            86_400_000L * 10,
        )
        writeNote(
            "launch-meeting.md",
            """---
type: Meeting
status: Active
tags:
  - android
  - launch
_favorite: true
Belongs to:
  - "[[Sync engine]]"
Related to:
  - "[[Dolomites route]]"
---

# Launch meeting

Final review before shipping the **native Android** rewrite with full Material 3 Expressive polish.

## Decisions

- [x] Default to normal Tolaria colors in Light and Dark mode
- [x] Move tablet New note button into the left navigation rail
- [ ] Run physical device TalkBack & Gboard verification

> Files-first Markdown means every note stays portable and readable forever.

Next up: align [[Sync engine]] conflict UX and prepare offline testing notes for [[Dolomites route]].
""",
            2 * 3_600_000L, // 2h ago
        )
        writeNote(
            "dolomites-route.md",
            "---\ntype: Place\nstatus: Planned\ntags:\n  - travel\n---\n\n# Dolomites route\n\nThree-day ridge loop starting from Cortina with offline GPX maps and hut reservations.\n",
            5 * 3_600_000L, // 5h ago
        )
        writeNote(
            "good-writing.md",
            "---\ntype: Essay\nstatus: Draft\ntags:\n  - craft\n---\n\n# Good writing\n\nClear writing starts with short sentences, concrete nouns, and cutting every throat-clearing opening.\n",
            28 * 3_600_000L, // Yesterday
        )
        writeNote(
            "sync-engine.md",
            "---\ntype: Project\nstatus: Active\ntags:\n  - git\n---\n\n# Sync engine\n\nJGit fast-forward, two-parent merge, 3x push retry without force-push, and 3-choice conflict resolution.\n",
            3 * 86_400_000L, // 3 days ago
        )
        val catalogStore = md.tolaria.android.core.storage.VaultCatalogStore(app.filesDir)
        catalogStore.registerLocalVault(
            md.tolaria.android.model.ManagedLocalVault(
                id = "personal",
                label = "Personal",
                directory = "Local Vaults/personal",
                alias = "personal",
            ),
            activate = true,
        )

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
        vm.setThemeMode(theme)
        vm.setPalette(ColorPalettePreset.TOLARIA)
        vm.selectScope(CollectionScope.Inbox)
        settle()
        return vm
    }
}
