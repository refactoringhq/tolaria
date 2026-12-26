import XCTest
@testable import TolariaCore

final class PropertyDisplayTests: XCTestCase {
    func testEveryValueTypePersistsAndTextClearsTheLastOverride() throws {
        for kind in InspectorKind.allCases where kind != .text {
            let edit = PropertyDisplayEdit(key: "  Priority ", kind: kind)
            let prefs = try VaultListPreferences().applying(edit)
            let stored = try XCTUnwrap(prefs.source)
            let value = kind == .list ? "tags" : kind.rawValue
            XCTAssertEqual(stored, #"{"propertyDisplayModes":{"Priority":"\#(value)"}}"#)
            let loaded = try VaultListPreferences(source: stored)
            XCTAssertEqual(loaded.displayModes, ["Priority": kind])
            XCTAssertEqual(loaded.suggestedKind(for: " Priority "), kind)
            XCTAssertEqual(loaded.suggestedKind(for: "priority"), .text)
            let cleared = try loaded.applying(PropertyDisplayEdit(key: "Priority", kind: .text))
            XCTAssertEqual(cleared.source, #"{"propertyDisplayModes":null}"#)
            XCTAssertTrue(cleared.displayModes.isEmpty)
        }
    }

    func testReloadedInspectorUsesModesBeforeValuesAndKeyHintsWithoutChangingRelationships() throws {
        let config = """
        {"propertyDisplayModes":{"Priority":"status","Stage":"boolean","Site":"url",
          "Due date":"color","Items":"tags","Manager":"number","_icon":"color"}}
        """
        let prefs = try VaultListPreferences(source: config)
        let item = note("""
        Priority: 5
        Stage: "false"
        Site: example.test/projects
        Due date: "#123456"
        Items: ["Last, First", Next]
        Manager: "[[Alex]]"
        _icon: rocket
        """)
        let inspector = InspectorSnapshot(note: item, displayModes: prefs.displayModes)
        XCTAssertEqual(inspector.fields.map(\.kind), [.status, .boolean, .url, .color, .list])
        XCTAssertEqual(inspector.fields.map(\.key), ["Priority", "Stage", "Site", "Due date", "Items"])
        XCTAssertEqual(inspector.relationships.map(\.key), ["Manager"])
        XCTAssertEqual(inspector.fields.last?.text, "\"Last, First\", Next")
        XCTAssertEqual(prefs.suggestedKind(for: "Due date"), .color)
        XCTAssertEqual(prefs.suggestedKind(for: "Start date"), .date)
        let before = InspectorSnapshot(note: item)
        XCTAssertEqual(before.fields.first?.kind, .number)
        XCTAssertEqual(item.field("Priority"), "5")
    }

    func testExplicitBooleanOverrideNeverTurnsArbitraryTextOrListsIntoQuickSwitches() throws {
        let item = note("One: [true]\nTwo: pending\nThree: 'off'\nFour: true")
        let modes: [String: InspectorKind] = ["One": .boolean, "Two": .boolean, "Three": .boolean]
        let inspector = InspectorSnapshot(note: item, displayModes: modes)
        XCTAssertEqual(inspector.fields.map(\.switchValue), [nil, nil, false, true])
        XCTAssertEqual(inspector.fields[1].text, "pending")
    }

    func testLegacyAndUnrelatedFutureSettingsRoundTripWhenSavingAndClearing() throws {
        let source = """
        {"property_display_modes":{" Priority ": "number","Other":"tags","Future":{"kind":42}},
         "inbox":{"noteListProperties":["Priority"]},"defaultNoteWidth":"wide",
         "unknown":{"exact":1234567890123456789012345,"source":"\\u0041"}}
        """
        let original = try VaultListPreferences(source: source)
        let updated = try original.applying(PropertyDisplayEdit(key: "Priority", kind: .status))
        let encoded = try XCTUnwrap(updated.source)
        XCTAssertTrue(encoded.contains(#""Future":{"kind":42}"#))
        XCTAssertTrue(encoded.contains(#""unknown":{"exact":1234567890123456789012345,"source":"\u0041"}"#))
        XCTAssertEqual(updated.defaultNoteWidth, .wide)
        XCTAssertEqual(updated.fields(for: .inbox), ["Priority"])
        XCTAssertEqual(updated.displayModes, ["Priority": .status, "Other": .list])
        let cleared = try updated.applying(PropertyDisplayEdit(key: "Priority", kind: nil))
        XCTAssertEqual(cleared.displayModes, ["Other": .list])
        XCTAssertTrue(try XCTUnwrap(cleared.source).contains(#""Future":{"kind":42}"#))
        XCTAssertEqual(try cleared.applying(PropertyDisplayEdit(key: "", kind: .color)).bytes, cleared.bytes)
    }

    func testClearingActiveModesDoesNotResurrectAnOlderMap() throws {
        let source = #"{"propertyDisplayModes":{"Stage":"status"},"property_display_modes":{"Old":"url"}}"#
        let prefs = try VaultListPreferences(source: source)
        let cleared = try prefs.applying(PropertyDisplayEdit(key: "Stage", kind: nil))
        XCTAssertTrue(cleared.displayModes.isEmpty)
        let reopened = try VaultListPreferences(source: XCTUnwrap(cleared.source))
        XCTAssertTrue(reopened.displayModes.isEmpty)
    }

    func testReadOnlyFutureConfigurationIsNeverReplacedImplicitly() throws {
        let edit = PropertyDisplayEdit(key: "Stage", kind: .url)
        for group in [#"[{"Stage":"url"}]"#, #"{"Stage":"stars"}"#, #"{"Stage":{"unknown":true}}"#,
                      #"{"Stage":"status"," Stage ":"number"}"#] {
            let raw = #"{"propertyDisplayModes":\#(group)}"#
            let original = try VaultListPreferences(source: raw)
            XCTAssertThrowsError(try original.applying(edit))
            XCTAssertEqual(original.source, raw)
        }
        let noOverrides = try VaultListPreferences(source: #"{"propertyDisplayModes":null}"#)
        XCTAssertEqual(try noOverrides.applying(edit).displayModes, ["Stage": .url])
    }

    func testVaultSaveReopensChipsAndInspectorAndRejectsStaleOrCrossVaultUpdates() throws {
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let empty = try store.read()
        let edit = PropertyDisplayEdit(key: "Site", kind: .url)
        let saved = try store.save(edit, replacing: empty)
        let reopened = try store.read()
        XCTAssertEqual(saved.bytes, reopened.bytes)
        let item = note("Site: example.test/notes")
        let library = Library(notes: [item])
        let snapshot = InspectorSnapshot(note: item, displayModes: reopened.displayModes)
        XCTAssertEqual(snapshot.fields.first?.kind, .url)
        XCTAssertEqual(reopened.chips(for: item, keys: ["Site"], library: library).first?.label, "example.test")
        XCTAssertEqual(try store.save(edit, replacing: reopened).bytes, saved.bytes)
        let other = VaultListStore(home: fixture.home, root: fixture.root.appending(path: "other"))
        XCTAssertThrowsError(try other.save(edit, replacing: reopened))
        XCTAssertThrowsError(try store.save(edit, replacing: empty))
        let clear = PropertyDisplayEdit(key: "Site", kind: .text)
        let restored = try store.save(clear, replacing: reopened)
        let chips = restored.chips(for: item, keys: ["Site"], library: library)
        XCTAssertEqual(chips.first?.label, "example.test/notes")
        XCTAssertTrue(try store.read().displayModes.isEmpty)
    }

    func testTypedPropertyEditsAndDisplayChoicesRoundTripIndependently() throws {
        let start = note("Priority: \"123\" # retain\nLabels: [\"Last, First\", second]")
        let edit = PropertyDisplayEdit(key: "Priority", kind: .number)
        let updated = try start.setting("Priority", to: "123", kind: .number)
        let item = Note(path: start.path, source: updated, modified: .distantPast)
        XCTAssertEqual(item.property("Priority")?.plain, true)
        XCTAssertEqual(item.body, start.body)
        let prefs = try VaultListPreferences().applying(edit)
        let sibling = note("Priority: '99'")
        let fields = InspectorSnapshot(note: sibling, displayModes: prefs.displayModes).fields
        XCTAssertEqual(fields.first?.kind, .number)
        XCTAssertEqual(sibling.property("Priority")?.plain, false)
        let cleared = try prefs.applying(PropertyDisplayEdit(key: "Priority", kind: .text))
        let restored = try item.setting("Priority", to: "123", kind: .text)
        XCTAssertTrue(restored.utf8.elementsEqual(start.source.utf8))
        XCTAssertEqual(InspectorSnapshot(note: sibling, displayModes: cleared.displayModes).fields.first?.kind, .text)
        let removed = try item.setting("Priority", to: nil, kind: .number)
        XCTAssertFalse(removed.contains("Priority:"))
        XCTAssertEqual(prefs.displayModes["Priority"], .number)
    }

    private func note(_ yaml: String) -> Note {
        Note(path: "Example.md", source: "---\n" + yaml + "\n---\n# Body", modified: .distantPast)
    }
}
