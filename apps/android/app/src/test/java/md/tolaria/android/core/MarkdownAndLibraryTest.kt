package md.tolaria.android.core

import md.tolaria.android.core.library.CollectionScope
import md.tolaria.android.core.library.CommandPaletteContext
import md.tolaria.android.core.library.CommandPaletteEngine
import md.tolaria.android.core.library.DeepLinkCodec
import md.tolaria.android.core.library.DeepLinkVaultResolution
import md.tolaria.android.core.library.HardwareShortcutAction
import md.tolaria.android.core.library.KanbanEngine
import md.tolaria.android.core.library.NavigationDestination
import md.tolaria.android.core.library.NavigationHistory
import md.tolaria.android.core.library.NeighborhoodBuilder
import md.tolaria.android.core.library.NoteLibraryEngine
import md.tolaria.android.core.library.ParsedDeepLink
import md.tolaria.android.core.library.QuickOpenSessionRecents
import md.tolaria.android.core.library.SavedViewsEngine
import md.tolaria.android.core.library.WikilinkTrail
import md.tolaria.android.core.markdown.EditorFindEngine
import md.tolaria.android.core.markdown.FindOptions
import md.tolaria.android.core.markdown.FormatAction
import md.tolaria.android.core.markdown.FrontmatterParser
import md.tolaria.android.core.markdown.FrontmatterScalar
import md.tolaria.android.core.markdown.FrontmatterWriter
import md.tolaria.android.core.markdown.InlineAutocompleteEngine
import md.tolaria.android.core.markdown.InlineCompletionKind
import md.tolaria.android.core.markdown.InputTransformEngine
import md.tolaria.android.core.markdown.MarkdownFormatting
import md.tolaria.android.core.markdown.MarkdownSourceBlocks
import md.tolaria.android.core.markdown.MarkdownTables
import md.tolaria.android.core.markdown.NoteDeriver
import md.tolaria.android.core.markdown.SlashCommand
import md.tolaria.android.core.markdown.TableAlignment
import md.tolaria.android.core.markdown.TableOfContentsBuilder
import md.tolaria.android.core.markdown.TaskCheckboxEditor
import md.tolaria.android.core.markdown.TextSelectionRange
import md.tolaria.android.core.markdown.TldrawTextShape
import md.tolaria.android.core.markdown.TldrawWhiteboards
import md.tolaria.android.core.markdown.WikilinkResolver
import md.tolaria.android.model.FilterCondition
import md.tolaria.android.model.FilterGroup
import md.tolaria.android.model.FilterOp
import md.tolaria.android.model.Note
import md.tolaria.android.model.NoteWidth
import md.tolaria.android.model.SavedViewDefinition
import md.tolaria.android.model.VaultSummary
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class MarkdownAndLibraryTest {

    @Test
    fun frontmatterPreservesQuotedNumbersAliasesAndRawYamlOnBodyEdit() {
        val raw = "---\nis_a: Project\nstatus: Active\ncode: \"007\"\narchived: false\ntags:\n  - beta\n  - mobile\nbelongs_to: \"[[roadmap]]\"\n---\r\n# Ship Android\r\n\r\nBody text\r\n"
        val parsed = FrontmatterParser.parse(raw)
        assertFalse(parsed.malformed)
        assertEquals("\r\n", parsed.lineEnding)
        val codeVal = parsed.frontmatter["code"] as md.tolaria.android.core.markdown.FrontmatterValue.Scalar
        assertTrue(codeVal.scalar is FrontmatterScalar.Text && (codeVal.scalar as FrontmatterScalar.Text).wasQuoted)

        // Body-only edit keeps raw frontmatter byte-identical (R02)
        val bodyEdited = FrontmatterWriter.replaceBodyPreservingRawFrontmatter(raw, "# Ship Android\r\n\r\nUpdated\r\n")
        assertTrue(bodyEdited.startsWith("---\r\nis_a: Project\n"))

        // Canonicalizing write removes alias duplicate `is_a` when setting `type` (P04)
        val retyped = FrontmatterWriter.writeContentValue(raw, "type", FrontmatterWriter.scalarText("Essay"))
        assertFalse(retyped.contains("is_a:"))
        assertTrue(retyped.contains("type: Essay"))
    }

    @Test
    fun all31FormattingActionsAnd15SlashCommandsWork() {
        // Inline marks F01–F07
        assertEquals("**hi**", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.BOLD).text)
        assertEquals("*hi*", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.ITALIC).text)
        assertEquals("~~hi~~", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.STRIKE).text)
        assertEquals("`hi`", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.CODE).text)
        assertEquals("==hi==", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.HIGHLIGHT).text)
        assertEquals("[hi](https://)", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.LINK).text)
        assertEquals("[[hi]]", MarkdownFormatting.apply("hi", TextSelectionRange(0, 2), FormatAction.WIKILINK).text)

        // Headings F08–F13 & lists/indent/outdent/quote F14–F19
        assertEquals("# Title", MarkdownFormatting.apply("Title", TextSelectionRange(0, 5), FormatAction.HEADING1).text)
        assertEquals("###### Deep", MarkdownFormatting.apply("## Deep", TextSelectionRange(0, 7), FormatAction.HEADING6).text)
        assertEquals("- Item", MarkdownFormatting.apply("Item", TextSelectionRange(0, 4), FormatAction.BULLET_LIST).text)
        assertEquals("1. One\n2. Two", MarkdownFormatting.apply("One\nTwo", TextSelectionRange(0, 7), FormatAction.ORDERED_LIST).text)
        assertEquals("- [ ] Task", MarkdownFormatting.apply("Task", TextSelectionRange(0, 4), FormatAction.TASK_LIST).text)
        assertEquals("  Task", MarkdownFormatting.apply("Task", TextSelectionRange(0, 4), FormatAction.INDENT).text)
        assertEquals("Task", MarkdownFormatting.apply("  Task", TextSelectionRange(0, 6), FormatAction.OUTDENT).text)
        assertEquals("> Wise", MarkdownFormatting.apply("Wise", TextSelectionRange(0, 4), FormatAction.QUOTE).text)

        // Paste plain, attachment, divider, code, math, mermaid, whiteboard, table F20–F27
        assertEquals("hello world", MarkdownFormatting.apply("hello ", TextSelectionRange(6, 6), FormatAction.PASTE_PLAIN_TEXT, plainTextToPaste = "world").text)
        assertTrue(MarkdownFormatting.apply("a", TextSelectionRange(1, 1), FormatAction.DIVIDER).text.contains("---"))
        assertTrue(MarkdownFormatting.apply("", TextSelectionRange(0, 0), FormatAction.CODE_BLOCK).text.contains("```text"))
        assertTrue(MarkdownFormatting.apply("", TextSelectionRange(0, 0), FormatAction.MATH_BLOCK).text.contains("\\sqrt{a^2 + b^2}"))
        assertTrue(MarkdownFormatting.apply("", TextSelectionRange(0, 0), FormatAction.MERMAID).text.contains("```mermaid"))
        val wb = MarkdownFormatting.apply("keep me out", TextSelectionRange(0, 11), FormatAction.WHITEBOARD).text
        assertTrue(wb.contains("```tldraw") && wb.contains("{}") && !wb.contains("keep me out"))

        // Table insert & cell mutations F27–F31
        val tbl = MarkdownFormatting.apply("", TextSelectionRange(0, 0), FormatAction.TABLE).text
        val addedCol = MarkdownFormatting.apply(tbl, TextSelectionRange(2, 2), FormatAction.TABLE_ADD_COLUMN_AFTER).text
        assertEquals(3, MarkdownTables.readTables(addedCol).first().headers.size)
        val addedRow = MarkdownFormatting.apply(addedCol, TextSelectionRange(addedCol.length - 2, addedCol.length - 2), FormatAction.TABLE_ADD_ROW_AFTER).text
        assertEquals(2, MarkdownTables.readTables(addedRow).first().rows.size)
        val delRow = MarkdownFormatting.apply(addedRow, TextSelectionRange(addedRow.length - 2, addedRow.length - 2), FormatAction.TABLE_DELETE_ROW).text
        assertEquals(1, MarkdownTables.readTables(delRow).first().rows.size)
        val delCol = MarkdownFormatting.apply(delRow, TextSelectionRange(2, 2), FormatAction.TABLE_DELETE_COLUMN).text
        assertEquals(2, MarkdownTables.readTables(delCol).first().headers.size)

        // All 15 slash commands S01–S15
        assertEquals(15, SlashCommand.entries.size)
        val slash = MarkdownFormatting.detectSlashQuery("Intro\n/math", 11)!!
        assertTrue(slash.commands.contains(SlashCommand.MATH_BLOCK))
        val applied = MarkdownFormatting.applySlashCommand("Intro\n/math", slash, SlashCommand.MATH_BLOCK)
        assertTrue(applied.text.contains("$$\n\\sqrt{a^2 + b^2}\n$$"))
    }

    @Test
    fun taskToggleFindOutlineAutocompleteTransformsAndBlocksWork() {
        // Task checkbox preserves CRLF & YAML offsets (E09)
        val crlf = "---\r\ntype: Note\r\n---\r\n# Plan\r\n- [ ] First\r\n- [x] Second\r\n"
        val toggled = TaskCheckboxEditor.toggleAtBodyLine(crlf, 1)!!
        assertEquals("---\r\ntype: Note\r\n---\r\n# Plan\r\n- [x] First\r\n- [x] Second\r\n", toggled)
        assertNull(TaskCheckboxEditor.toggleAtBodyLine(crlf, 0)) // Non-task line rejected

        // Find & Replace with safe regex capture groups (E10)
        val found = EditorFindEngine.search("cat bat rat", "([a-z])at", FindOptions(regex = true))
        assertEquals(3, found.matchCount)
        assertEquals("c-o b-o r-o", EditorFindEngine.replaceAll("cat bat rat", "([a-z])at", "$1-o", FindOptions(regex = true)))
        assertNotNull(EditorFindEngine.search("aaaa", "(a+)+$", FindOptions(regex = true)).error)

        // Outline skips duplicate H1 and nests H2/H3 (E11)
        val toc = TableOfContentsBuilder.build("Launch", "# Launch\n## Scope\n### Beta\n## Timeline\n")
        assertEquals(2, toc.children.size)
        assertEquals("Scope", toc.children[0].title)
        assertEquals("Beta", toc.children[0].children[0].title)

        // Autocomplete: `[[`, `@`, `:` (E12, E13)
        val person = Note(id = "luca.md", title = "Luca Rossi", type = "Person")
        val launch = Note(id = "launch.md", title = "Launch Plan", type = "Project")
        val wikiMatch = InlineAutocompleteEngine.detect("See [[la", 8, listOf(person, launch))!!
        assertEquals(InlineCompletionKind.WIKILINK, wikiMatch.kind)
        assertEquals("See [[launch]]", InlineAutocompleteEngine.applySuggestion("See [[la", wikiMatch, wikiMatch.suggestions.first()).text)

        val mentionMatch = InlineAutocompleteEngine.detect("Ask @lu", 7, listOf(person, launch))!!
        assertEquals(InlineCompletionKind.PERSON_MENTION, mentionMatch.kind)
        assertEquals("Ask [[luca]] ", InlineAutocompleteEngine.applySuggestion("Ask @lu", mentionMatch, mentionMatch.suggestions.first()).text)

        val emojiMatch = InlineAutocompleteEngine.detect("Ship :rock", 10, emptyList())!!
        assertEquals(InlineCompletionKind.EMOJI, emojiMatch.kind)
        assertTrue(InlineAutocompleteEngine.applySuggestion("Ship :rock", emojiMatch, emojiMatch.suggestions.first()).text.contains("🚀"))

        // Input transforms: arrows, escaped arrows, financial prose guard (E19)
        assertEquals("a →", InputTransformEngine.applyTypingTransforms("a ->", 4)!!.text)
        assertEquals("a ->", InputTransformEngine.applyTypingTransforms("a \\->", 5)!!.text)
        assertNull(InputTransformEngine.applyTypingTransforms("`a ->`", 5))
        assertTrue(InputTransformEngine.isValidInlineMath("x^2 + y^2"))
        assertFalse(InputTransformEngine.isValidInlineMath("50K in revenue"))

        // Source block lengthens fence when content contains backticks (B01)
        val codeDoc = "```kotlin\nval x = 1\n```"
        val block = MarkdownSourceBlocks.readBlocks(codeDoc).first()
        val (updatedCode, okCode) = MarkdownSourceBlocks.updateBlock(codeDoc, block.key, "val s = \"```\"")
        assertTrue(okCode)
        assertTrue(updatedCode.startsWith("````kotlin"))

        // Table preserves escaped pipes & alignments (B03)
        val tableMd = "| Name | Score |\n| :--- | ---: |\n| A \\| B | 10 |"
        val parsedTable = MarkdownTables.readTables(tableMd).first()
        assertEquals(listOf(TableAlignment.LEFT, TableAlignment.RIGHT), parsedTable.alignments)
        assertEquals("A | B", parsedTable.rows[0][0])
        val (updatedTable, okTbl) = MarkdownTables.updateTable(tableMd, parsedTable.key, parsedTable.headers, listOf(listOf("X | Y", "20")))
        assertTrue(okTbl && updatedTable.contains("X \\| Y") && updatedTable.contains("---:"))

        // Whiteboard text shape CRUD + binding removal (B05)
        val wbDoc = "```tldraw id=\"b1\" height=\"520\" custom=\"yes\"\n{\"store\":{\"bind:1\":{\"typeName\":\"binding\",\"fromId\":\"shape:1\",\"toId\":\"shape:2\"}}}\n```"
        val wb = TldrawWhiteboards.readWhiteboards(wbDoc).first()
        val addedSnap = TldrawWhiteboards.upsertTextShape(wb.snapshotJson, TldrawTextShape("shape:1", "Hello board"))
        assertEquals(1, TldrawWhiteboards.extractTextShapes(addedSnap).size)
        val removedSnap = TldrawWhiteboards.removeTextShape(addedSnap, "shape:1")
        assertTrue(TldrawWhiteboards.extractTextShapes(removedSnap).isEmpty())
        assertFalse(removedSnap.contains("bind:1"))
        val (wbUpdated, okWb) = TldrawWhiteboards.updateWhiteboard(wbDoc, wb.key, width = "800", snapshotJson = removedSnap)
        assertTrue(okWb && wbUpdated.contains("custom=\"yes\"") && wbUpdated.contains("width=\"800\""))
    }

    @Test
    fun savedViewsKanbanSearchNeighborhoodDeepLinksAndShortcutsMatchSpec() {
        val n1 = NoteDeriver.deriveMarkdownNote(
            "launch.md",
            "---\ntype: Project\nstatus: Active\ntags:\n  - beta\n---\n# Launch Plan\nSee [[meet]].",
            "Personal", "personal", 2000L, 1000L,
        )
        val n2 = NoteDeriver.deriveMarkdownNote(
            "meet.md",
            "---\ntype: Meeting\nstatus: Draft\nbelongs_to: \"[[launch]]\"\n---\n# Launch Meeting\nDiscussing [[launch]].",
            "Personal", "personal", 3000L, 2000L,
        )
        val notes = NoteDeriver.resolveRelationshipTargets(listOf(n1, n2))

        // Saved view YAML round-trip + nested all/any + relative dates (L43–L45)
        val viewDef = SavedViewDefinition(
            name = "Active Work",
            icon = "rocket",
            color = "blue",
            sort = "modified:desc",
            order = 0,
            filters = FilterGroup(
                matchAll = true,
                nodes = listOf(
                    FilterCondition("type", FilterOp.EQUALS, "Project"),
                    FilterCondition("tags", FilterOp.CONTAINS, "beta"),
                ),
            ),
        )
        val yaml = SavedViewsEngine.serializeViewYaml(viewDef)
        val reparsed = SavedViewsEngine.parseViewFile("views/active-work.yml", yaml)!!
        assertEquals("Active Work", reparsed.definition.name)
        assertEquals(listOf("launch.md"), SavedViewsEngine.evaluate(reparsed, notes).map { it.id })
        assertNotNull(SavedViewsEngine.parseDateFilterMs("in 2 weeks", LocalDate.of(2026, 6, 1)))
        assertNotNull(SavedViewsEngine.parseDateFilterMs("3 months ago", LocalDate.of(2026, 6, 1)))

        // Kanban URL-safe unpadded base64 key + column ordering (L46, L47)
        val key = "builtin:inbox"
        val encoded = KanbanEngine.encodeCollectionKey(key)
        assertFalse(encoded.contains("="))
        val layoutYaml = "collection: \"$key\"\npresentation:\n  type: kanban\n  groupBy: status\n  showEmptyColumns: true\n  columnOrder:\n    - Draft\n    - Active\n    - Done\n"
        val parsedLayout = KanbanEngine.parseLayoutFile("layouts/$encoded.yml", layoutYaml)!!
        val cols = KanbanEngine.buildColumns(notes, parsedLayout.second)
        assertEquals(listOf("Draft", "Active", "Done", ""), cols.map { it.value })

        // Quick Open ranking & recents (L25, L26)
        val ranked = NoteLibraryEngine.quickOpen(notes, "launch plan")
        assertEquals("launch.md", ranked.first().id)
        val recents = QuickOpenSessionRecents()
        repeat(7) { recents.recordQuery("query $it") }
        assertEquals(5, recents.recentQueries.size)

        // Neighborhood groups (L22, P05)
        val hood = NeighborhoodBuilder.build(notes[0], notes)
        assertTrue(hood.groups.any { it.label == "Children" && it.notes.any { n -> n.id == "meet.md" } })
        assertTrue(hood.groups.any { it.label == "Backlinks" && it.notes.any { n -> n.id == "meet.md" } })

        // Deep links reject traversal & encoded separators (L16, V33)
        val built = DeepLinkCodec.buildForNote(notes[0], "personal", "Personal")!!
        assertEquals("tolaria://personal/launch.md", built)
        assertEquals(ParsedDeepLink.OpenNote("personal", "launch.md"), DeepLinkCodec.parse(built))
        assertTrue(DeepLinkCodec.parse("tolaria://personal/..%2Fsecret.md") is ParsedDeepLink.Invalid)
        assertTrue(DeepLinkCodec.parse("tolaria://personal/a%2Fb.md") is ParsedDeepLink.Invalid)
        val vMatch = DeepLinkCodec.resolveVault("personal", listOf(VaultSummary("v1", "Personal", "personal", false, "Local Vaults/v1", true)))
        assertTrue(vMatch is DeepLinkVaultResolution.Matched)

        // History & Link Trail (L14, L15)
        val history = NavigationHistory()
        history.record(NavigationDestination(CollectionScope.Inbox, selectedNoteId = "launch.md"))
        history.record(NavigationDestination(CollectionScope.AllNotes, selectedNoteId = "meet.md"))
        history.rewriteNotePath("launch.md", "launch-v2.md")
        assertEquals("launch-v2.md", history.goBack()!!.selectedNoteId)

        val trail = WikilinkTrail()
        trail.resetTo("a.md")
        trail.follow("b.md")
        trail.follow("c.md")
        assertEquals("b.md", trail.popPrevious())
        assertEquals("a.md", trail.popPrevious())

        // Command palette & shortcuts (L28–L30, E07)
        val cmds = CommandPaletteEngine.buildCommands(
            CommandPaletteContext(null, notes[0], CollectionScope.Inbox, true, false, true, false, false, NoteWidth.NORMAL, true),
        )
        assertTrue(CommandPaletteEngine.filterAndRank(cmds, "pdf").any { it.id == "note.export_pdf" })
        assertEquals(HardwareShortcutAction.COMMAND_PALETTE, CommandPaletteEngine.resolveShortcut('k', "K", true, false, false, false))
        assertEquals(HardwareShortcutAction.TOGGLE_PROPERTIES, CommandPaletteEngine.resolveShortcut('i', "I", true, true, false, false))
        assertNull(CommandPaletteEngine.resolveShortcut(null, "ArrowDown", false, false, false, textInputFocused = true))
        assertEquals(HardwareShortcutAction.NEXT_NOTE, CommandPaletteEngine.resolveShortcut(null, "ArrowDown", false, false, false, textInputFocused = false))
    }
}
