package md.tolaria.android.ui

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.core.app.ApplicationProvider
import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.model.ColorPalettePreset
import md.tolaria.android.model.ThemeMode
import md.tolaria.android.state.ActiveOverlay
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
 * across Phone (412x844dp), Portrait Tablet (740x1020dp), and Landscape Tablet (1240x820dp)
 * in Tolaria Light & Dark modes for pixel-perfect QA against `refactoringhq/tolaria-ui`.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w412dp-h844dp-xhdpi")
class TolariaVisualScreenshotTest {
    @get:Rule
    val composeRule = createAndroidComposeRule<ComponentActivity>()

    private lateinit var app: Application
    private val outDir: File by lazy {
        File("/home/deploy/t3-repos/tolaria-android/apps/android/build/qa-screenshots").apply { mkdirs() }
    }

    @Before
    fun setUp() {
        app = ApplicationProvider.getApplicationContext()
        app.filesDir.listFiles()?.forEach { it.deleteRecursively() }
    }

    private fun settle() {
        ShadowLooper.idleMainLooper()
        composeRule.waitForIdle()
        composeRule.mainClock.advanceTimeBy(400L)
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
    fun capturePhonePrototypeComparisonSuite() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)

        // 1. Phone Light Inbox (vs top-phone.png)
        savePng("proto-01-phone-inbox-light.png")

        // 2. Phone Dark Inbox (vs darkinbox.png)
        vm.setThemeMode(ThemeMode.DARK)
        savePng("proto-02-phone-inbox-dark.png")
        vm.setThemeMode(ThemeMode.LIGHT)

        // 3. Phone Active Search (vs top-active.png)
        vm.startSearch()
        savePng("proto-03-phone-search-active.png")
        vm.endSearch()

        // 4. Phone Navigation Drawer (vs drawer.png)
        vm.setDrawerOpen(true)
        savePng("proto-04-phone-drawer.png")
        vm.setDrawerOpen(false)

        // 5. Phone Editor Rich Reading (Launch meeting)
        vm.openNote("Work/launch-meeting.md")
        savePng("proto-05-phone-editor-view.png")

        // 6. Phone Editor Active Editing (vs edit.png)
        vm.startEditing()
        savePng("proto-06-phone-editor-edit.png")
        vm.finishEditing()

        // 7. Phone Properties Bottom Sheet (vs properties.png)
        vm.toggleInspector(windowWidthDp = 412)
        savePng("proto-07-phone-properties.png")
        vm.toggleInspector(windowWidthDp = 412)

        // 8. Phone Note Actions Sheet
        vm.pushOverlay(ActiveOverlay.NoteActions("Work/launch-meeting.md"))
        savePng("proto-12-phone-note-actions.png")
        vm.popOverlay()

        // 9. Phone Kanban with Status Tabs
        vm.closePhoneEditorToList()
        vm.toggleKanbanOverride(currentlyKanban = false)
        savePng("proto-08-phone-kanban.png")
        vm.toggleKanbanOverride(currentlyKanban = true)

        // 10. Phone Checklists (vs proof-tasks.png)
        vm.pushOverlay(ActiveOverlay.Checklists)
        savePng("proto-09-phone-checklists.png")
        vm.popOverlay()

        // 11. Phone Settings (vs settings.png)
        vm.pushOverlay(ActiveOverlay.Settings)
        savePng("proto-10-phone-settings.png")
        vm.popOverlay()

        // 12. Phone Welcome (vs welcome-home.png)
        vm.pushOverlay(ActiveOverlay.Welcome)
        savePng("proto-11-phone-welcome.png")
        vm.popOverlay()

        // 13. Phone Create from Template
        vm.pushOverlay(ActiveOverlay.CreateFromTemplate)
        savePng("proto-13-phone-templates.png")
        vm.popOverlay()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1240dp-h820dp-mdpi")
    fun captureTabletLandscapePrototypeComparisonSuite() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)
        vm.openNote("Work/launch-meeting.md")

        // 14. Tablet Landscape 3-Pane Split (vs top-tab.png)
        savePng("proto-14-tablet-landscape-split.png")

        // 15. Tablet Landscape Properties Trade-off (vs top-props.png)
        vm.toggleInspector(windowWidthDp = 1240)
        savePng("proto-15-tablet-landscape-props.png")

        // 16. Tablet Landscape Dark Properties (vs dark.png)
        vm.setThemeMode(ThemeMode.DARK)
        savePng("proto-16-tablet-landscape-props-dark.png")

        // 17. Tablet Landscape Full-Width Kanban Board (vs board.png)
        vm.setThemeMode(ThemeMode.LIGHT)
        vm.toggleInspector(windowWidthDp = 1240)
        vm.toggleKanbanOverride(currentlyKanban = false)
        savePng("proto-17-tablet-landscape-board.png")
        vm.toggleKanbanOverride(currentlyKanban = true)

        // 23. Tablet Landscape Focus Mode (hides sidebar & list)
        vm.toggleFocusMode()
        savePng("proto-23-tablet-landscape-focus.png")
        vm.toggleFocusMode()

        // 24. Tablet Landscape Centered Settings Dialog (498dp rounded-27dp)
        vm.pushOverlay(ActiveOverlay.Settings)
        savePng("proto-24-tablet-landscape-settings.png")
        vm.popOverlay()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w740dp-h1020dp-mdpi")
    fun captureTabletPortraitRailPrototypeComparison() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)
        // 18. Tablet Portrait 80dp Navigation Rail (vs top-port.png)
        savePng("proto-18-tablet-portrait-rail.png")

        // 19. Tablet Portrait Editor + 310dp Right Properties Dock
        vm.openNote("Work/launch-meeting.md")
        vm.toggleInspector(windowWidthDp = 740)
        savePng("proto-19-tablet-portrait-editor-props.png")
        vm.toggleInspector(windowWidthDp = 740)

        // 20. Tablet Portrait Centered Settings Dialog
        vm.pushOverlay(ActiveOverlay.Settings)
        savePng("proto-20-tablet-portrait-settings.png")
        vm.popOverlay()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w960dp-h720dp-mdpi")
    fun captureTabletNarrowLandscapeFoldableComparison() {
        val vm = launchPrototypeSampleVault(ThemeMode.LIGHT)
        vm.openNote("Work/launch-meeting.md")

        // 21. Narrow Landscape / Foldable (960dp): 80dp Rail + Split List + Editor
        savePng("proto-21-tablet-narrow-split.png")

        // 22. Narrow Landscape / Foldable (960dp): Editor + 310dp Properties Dock
        vm.toggleInspector(windowWidthDp = 960)
        savePng("proto-22-tablet-narrow-props.png")
    }

    private fun launchPrototypeSampleVault(theme: ThemeMode): TolariaViewModel {
        val now = System.currentTimeMillis()
        val vaultDir = File(app.filesDir, "Local Vaults/personal").apply { mkdirs() }
        File(vaultDir, "Work").mkdirs()
        File(vaultDir, "Writing").mkdirs()
        File(vaultDir, "views").mkdirs()

        fun writeNote(relPath: String, content: String, ageMs: Long) {
            val f = File(vaultDir, relPath)
            f.parentFile?.mkdirs()
            f.writeText(content)
            f.setLastModified(now - ageMs)
        }

        // Types matching prototype palette
        writeNote("type-meeting.md", "---\ntype: Type\n_icon: calendar\n_color: orange\n_sidebar_label: Meetings\n---\n\n# Meeting\n", 86_400_000L * 20)
        writeNote("type-place.md", "---\ntype: Type\n_icon: pin\n_color: green\n_sidebar_label: Places\n---\n\n# Place\n", 86_400_000L * 20)
        writeNote("type-essay.md", "---\ntype: Type\n_icon: feather\n_color: purple\n_sidebar_label: Essays\n---\n\n# Essay\n", 86_400_000L * 20)
        writeNote("type-idea.md", "---\ntype: Type\n_icon: light\n_color: orange\n_sidebar_label: Ideas\n---\n\n# Idea\n", 86_400_000L * 20)
        writeNote("type-book.md", "---\ntype: Type\n_icon: book\n_color: red\n_sidebar_label: Books\n---\n\n# Book\n", 86_400_000L * 20)
        writeNote("type-project.md", "---\ntype: Type\n_icon: project\n_color: blue\n_sidebar_label: Projects\n---\n\n# Project\n", 86_400_000L * 20)

        // Saved Views matching prototype drawer/sidebar
        writeNote(
            "views/active-projects.yml",
            "name: Active projects\nicon: project\ncolor: purple\nfilters:\n  matchAll: true\n  nodes:\n    - field: type\n      op: equals\n      value: Project\n",
            86_400_000L * 10,
        )
        writeNote(
            "views/reading-list.yml",
            "name: Reading list\nicon: book\ncolor: orange\nfilters:\n  matchAll: true\n  nodes:\n    - field: type\n      op: equals\n      value: Book\n",
            86_400_000L * 10,
        )

        // 7 Inbox Notes (exact order & content matching top-phone.png / top-tab.png / top-props.png)
        writeNote(
            "Work/launch-meeting.md",
            """---
type: Meeting
status: In progress
Owner: Mia
Priority: High
Belongs to:
  - "[[Launch plan]]"
---

# Launch meeting

Move the review to Friday. Let's give the team one more day to try the new editor.

We'll walk through the [[Launch plan|launch plan]] together and decide what ships in the first beta.

## Next steps

- [x] Confirm the room
- [ ] Invite the design team
- [ ] Share the release notes

## Open question

Can a new user capture a thought before setting up sync?

Try it on a fresh install in airplane mode, then reconnect and open the note on a second device.

## Friday's review

Meet in the studio at 10. Mia will bring the two phones. We'll use the same sample notes on both.
""",
            15 * 60_000L, // Today
        )
        writeNote(
            "dolomites-in-july.md",
            """---
type: Place
status: Draft
_favorite: true
---

# Dolomites in July

Take the early train to Bolzano, then head up to the lake before sunset.

![Dolomites](art:lake)

## Packing list

- [ ] Walking shoes
- [ ] Film for the Contax
- [ ] A good book
""",
            55 * 60_000L, // Today
        )
        writeNote(
            "Writing/the-craft-of-editing.md",
            """---
type: Essay
status: Draft
---

# The craft of editing

Good editing starts with knowing what to leave alone. The shortest route to clarity is removing everything that hesitates.
""",
            130 * 60_000L, // Today
        )
        writeNote(
            "an-inbox-for-ideas.md",
            """---
type: Idea
status: Draft
---

# An inbox for ideas

What if every new thought had a home before it had a category? Capture first, organize when ready.
""",
            26 * 3_600_000L, // Yesterday
        )
        writeNote(
            "Writing/the-creative-act.md",
            """---
type: Book
status: In progress
_favorite: true
---

# The Creative Act

Rick Rubin on noticing the details we usually filter out. Leave some space for the unexpected.
""",
            28 * 3_600_000L, // Yesterday
        )
        writeNote(
            "letters-in-the-city.md",
            """---
type: Note
status: Draft
---

# Letters in the city

Collecting signs, shop windows and posters from my walks around town.

![Poster](art:poster)
""",
            32 * 3_600_000L, // Yesterday
        )
        writeNote(
            "Writing/monday-reflections.md",
            """---
type: Note
status: Draft
---

# Monday reflections

One quiet morning a week for reading without a plan. Start with [[The Creative Act]].
""",
            4 * 86_400_000L, // Earlier
        )

        // Organized Project note (gives Launch meeting its Backlink · 1 and adds Checklists tasks)
        writeNote(
            "Work/launch-plan.md",
            """---
type: Project
status: In progress
_organized: true
_favorite: true
---

# Launch plan

Shipping Tolaria native Android across phones and tablets. Review notes from [[Launch meeting]].

## Tasks

- [x] Finalize typography scale
- [ ] Review the capture flow
- [ ] Send ten invitations
""",
            5 * 86_400_000L,
        )
        writeNote(
            "Work/studio-notes.md",
            "---\ntype: Note\nstatus: Done\n_organized: true\n---\n\n# Studio notes\n\nHardware testing checklist for phone and tablet.\n",
            6 * 86_400_000L,
        )
        writeNote(
            "Writing/design-as-art.md",
            "---\ntype: Book\nstatus: Done\n_organized: true\n---\n\n# Design as Art\n\nBruno Munari on clarity, everyday objects, and visual rhythm.\n",
            7 * 86_400_000L,
        )
        writeNote(
            "old-draft.md",
            "---\ntype: Note\n_archived: true\n---\n\n# Old draft\n\nArchived scratchpad.\n",
            12 * 86_400_000L,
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
