import XCTest
@testable import TolariaCore

final class NoteFactoryTests: XCTestCase {
    let now = Date(timeIntervalSince1970: 1_700_000_000.8)

    func testBlankAndNamedCreationAndPathCollisions() throws {
        let blank = try make()
        XCTAssertEqual(blank.path, "untitled-note-1700000000.md")
        XCTAssertEqual(blank.modified, now)
        XCTAssertEqual(blank.source, "---\ntype: Note\n---\n\n# \n\n")
        let second = try make(notes: [blank])
        XCTAssertEqual(second.path, "untitled-note-1700000000-2.md")
        XCTAssertEqual(try make(notes: [second, blank]).path, "untitled-note-1700000000-3.md")
        let named = try make(" Dune ", folder: "Books/Frank Herbert")
        XCTAssertEqual(named.source, "---\ntitle: Dune\ntype: Note\n---\n")
        XCTAssertEqual(named.path, "Books/Frank Herbert/dune.md")
        XCTAssertThrowsError(try make("DUNE", folder: "books/frank herbert", notes: [named]))
    }

    func testUnicodeTitleAndFolderValidation() throws {
        let note = try make("東京都: Café #１")
        XCTAssertEqual(note.path, "東京都-café-1.md")
        XCTAssertEqual(note.title, "東京都: Café #１")
        let tricky = try make("Draft\n---\n_archived: true")
        XCTAssertFalse(tricky.archived)
        XCTAssertFalse(tricky.invalidFrontmatter)
        for folder in ["../Inbox", "x/../y", "/absolute", "a\\b", "a//b"] {
            XCTAssertThrowsError(try make("Draft", folder: folder))
        }
    }

    func testSharedDesktopFixtureAndScalarTypes() throws {
        let type = definition("""
        Status: Active
        Budget: 250
        Archived: false
        Blank: "  "
        Color: red
        sidebar label: Projects
        _private: hidden
        title: Project
        Depends On:
          - "[[Roadmap]]"
          - "[[Plan]]"
        """)
        let note = try make("Draft", type: "project", notes: [type])
        XCTAssertEqual(note.source, """
        ---
        title: Draft
        type: Project
        Status: Active
        Budget: 250
        Depends On:
          - "[[Roadmap]]"
          - "[[Plan]]"
        ---

        """)
        XCTAssertEqual(note.status, "Active")
        XCTAssertEqual(note.title, "Draft")
        XCTAssertFalse(note.archived)
    }

    func testLegacyTypesMixedDefaultsAndRelationshipPlaceholders() throws {
        let type = definition("""
        Author: ["[[person/ana|Ana]]"]
        Depends: false
        Rating: 0
        Product: "0012"
        States: [Ready, "1", false]
        belongs_to: Person
        has_child: Child
        Unset: null
        Pending:
        owner: Alicia
        cadence: weekly
        Aliases: [Task]
        _display: sheet
        """, tag: "Is A: '[[Type.md|Kind]]'")
        let note = try make("Meeting", type: "[[types/custom.md|Project]]", notes: [type])
        XCTAssertEqual(note.type, "Project")
        XCTAssertTrue(note.source.contains("Author: \"[[person/ana|Ana]]\""))
        XCTAssertTrue(note.source.contains("Depends: false"))
        XCTAssertTrue(note.source.contains("Rating: 0"))
        XCTAssertTrue(note.source.contains("Product: \"0012\""))
        XCTAssertTrue(note.source.contains("States:\n  - Ready\n  - \"1\"\n  - false"))
        for key in ["belongs_to", "has_child", "Unset", "Pending", "owner", "cadence", "Aliases", "_display"] {
            XCTAssertNil(note.field(key))
        }
        XCTAssertEqual(try make("Another", type: "Task", notes: [type]).field("Rating"), "0")
    }

    func testMultilineTemplatePreservesBodyWithoutDuplicatingHeading() throws {
        let note = definition("template: |+\n  ## Overview\n\n  - [[Plan]]\n")
        let expected = "## Overview\n\n- [[Plan]]\n\n"
        XCTAssertEqual(try make(type: "Project", notes: [note]).body, "\n# \n\n" + expected)
        XCTAssertEqual(try make("Idea", type: "Project", notes: [note]).body, "\n" + expected)
        let legacy = definition(#"_template: "\n\n# Weekly\n\nNotes\n""#)
        let result = try make(type: "Project", notes: [legacy])
        XCTAssertEqual(result.body, "\n\n\n# Weekly\n\nNotes\n")
    }

    func testDefaultTypeBootstrapCannotClobberExistingNotes() throws {
        let basic = try XCTUnwrap(NoteFactory.defaultNoteTypeIfMissing(notes: [], now: now))
        XCTAssertEqual(basic.path, "note.md")
        XCTAssertEqual(basic.source, "---\ntype: Type\n---\n\n# Note\n")
        XCTAssertNil(NoteFactory.defaultNoteTypeIfMissing(notes: [basic], now: now))
        let custom = definition("_color: blue", name: "note")
        XCTAssertNil(NoteFactory.defaultNoteTypeIfMissing(notes: [custom], now: now))
        let conflict = try make("Note")
        XCTAssertNil(NoteFactory.defaultNoteTypeIfMissing(notes: [conflict], now: now))
    }

    func testUserDefinedTagsDefaultWithoutCopyingTypeAliases() throws {
        let type = definition("tags: [design, first]\naliases: [Initiative]")
        let instance = try make("Sprint", type: "Initiative", notes: [type])
        XCTAssertEqual(instance.tags, ["design", "first"])
        XCTAssertEqual(instance.aliases, [])
    }

    func testEditingTypeMetadataIsSurgicalAndReusable() throws {
        let file = definition("""
        # keep
        _color: red
        _sidebar_label: Projects
        _icon: tray
        _sort: title
        _order: 4
        visible: false
        _list_properties_display: [Status, Priority]
        template: |-
          ## Original
        """)
        let type = try XCTUnwrap(TypeDefinition(file))
        XCTAssertFalse(type.visible)
        XCTAssertEqual(type.label, "Projects")
        XCTAssertEqual(type.order, 4)
        XCTAssertEqual(type.listPropertiesDisplay, ["Status", "Priority"])
        let update = try type.setting(.color, to: "#12AAEF", now: now)
        let expected = file.source.replacingOccurrences(of: "_color: red", with: "_color: \"#12AAEF\"")
        XCTAssertEqual(update.note.source, expected)
        let template = "## Today\n\n  - Read\n\n"
        let edited = try update.setting(.template, to: template, now: now)
        XCTAssertEqual(edited.template, template)
        let schema = try edited.settingProperty("Published", to: "false", now: now)
        let linked = try schema.settingRelationship("Author", to: ["[[Anna]]", "[[Bob]]"], now: now)
        XCTAssertEqual(linked.note.path, file.path)
        XCTAssertEqual(linked.note.body, file.body)
        let example = try make(type: "Project", notes: [linked.note])
        XCTAssertEqual(example.field("Published"), "false")
        XCTAssertEqual(example.field("Author"), "[[Anna]], [[Bob]]")
        XCTAssertEqual(example.body, "\n# \n\n" + template)
        XCTAssertThrowsError(try schema.settingProperty("type", to: "Note", now: now))
        XCTAssertThrowsError(try type.setting(.order, to: "five", now: now))
    }

    func testTypeCreationRejectsEquivalentNamesAndPreservesUnicode() throws {
        let type = try TypeDefinition.create(name: "  notes ", notes: [], now: now)
        XCTAssertEqual(type.name, "Note")
        XCTAssertThrowsError(try TypeDefinition.create(name: "Note", notes: [type.note], now: now))
        let recipe = try make("停智慧", type: "Type", folder: "Recipes")
        XCTAssertEqual(recipe.path, "停智慧.md")
        XCTAssertEqual(recipe.type, "Type")
        XCTAssertThrowsError(try make(type: "Type"))
        XCTAssertThrowsError(try make("Plan\n# Another", type: "Type"))
        let collision = try make("New type")
        XCTAssertThrowsError(try TypeDefinition.create(name: "New Type", notes: [collision], now: now))
    }

    private func make(
        _ title: String = "", type: String = "Note", folder: String? = nil, notes: [Note] = []
    ) throws -> Note {
        try NoteFactory.make(title: title, type: type, folder: folder, notes: notes, now: now)
    }

    private func definition(_ yaml: String, name: String = "Project", tag: String = "type: Type") -> Note {
        let text = "---\n" + tag + "\n" + yaml + "\n---\n# " + name + "\n"
        return Note(path: "types/custom.md", source: text, modified: now)
    }
}
