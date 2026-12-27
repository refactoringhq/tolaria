import XCTest
@testable import TolariaCore

final class NoteAppearanceTests: XCTestCase {
    func testWidthResolutionOnlyAcceptsKnownScalarsAndNeverMutatesNotes() throws {
        let defaults = try VaultListPreferences(source: #"{"defaultNoteWidth":" wIDE "}"#)
        XCTAssertEqual(defaults.defaultNoteWidth, .wide)
        for header in ["", "_width: expanded", "_width: [normal]", "_width: ~"] {
            let item = note(header)
            XCTAssertEqual(item.resolvedWidth(in: defaults), .wide)
            XCTAssertEqual(item.resolvedWidth(in: VaultListPreferences()), .normal)
            XCTAssertEqual(item.source, note(header).source)
        }
        let item = note("Width: ' NORMAL  '")
        XCTAssertEqual(item.resolvedWidth(in: defaults), .normal)
        let updated = try item.setting("_width", to: item.resolvedWidth(in: defaults).opposite.rawValue,
                                       kind: .text)
        XCTAssertTrue(updated.contains("_width: \"wide\""))
        XCTAssertEqual(note(source: updated).noteWidth, .wide)
    }

    func testNoteIconRespectsAliasesAndLeavesBodyAndNeighboringValuesIntact() throws {
        let before = "\u{FEFF}---\r\nIcon: old  # keep\r\n_width: wide\r\nFuture: [1, 2]\r\n---\r\n# Title\r\n"
        let rocket = try XCTUnwrap(NoteIconValue.clean("  🚀  "))
        let saved = try note(source: before).setting("_icon", to: rocket, kind: .text)
        XCTAssertEqual(note(source: saved).noteIcon, "🚀")
        XCTAssertEqual(saved, before.replacingOccurrences(of: "Icon: old", with: "_icon: \"🚀\""))
        let cleared = try note(source: saved).setting("_icon", to: nil)
        XCTAssertEqual(cleared, before.replacingOccurrences(of: "Icon: old  ", with: ""))
        XCTAssertNil(note(source: cleared).noteIcon)
        XCTAssertNil(NoteIconValue.clean(" \n "))
        XCTAssertNil(NoteIconValue.clean("one\ntwo"))
        XCTAssertNil(NoteIconValue.clean("[a, b]"))
    }

    func testPreservesUnknownIconsAndKeepsUnsupportedMetadataReadOnly() {
        let unknown = note("_icon: some-future-name")
        XCTAssertEqual(unknown.noteIcon, "some-future-name")
        XCTAssertFalse(note("_icon: [rocket]").acceptsNoteIcon)
        XCTAssertFalse(note("_width: { custom: 1 }").acceptsNoteWidth)
        XCTAssertFalse(note("_icon: [").acceptsNoteIcon)
        XCTAssertTrue(note("_width: [unexpected]").acceptsNoteIcon)
        XCTAssertTrue(note("").acceptsNoteWidth)
    }

    func testIconNamesUseMobileAliasesAndUnicodeWithoutShowingUnknownNames() {
        let catalog = NoteIconCatalog(names: ["rocket", "folder-open", "file-text", "user-circle"])
        XCTAssertEqual(catalog.resolve(" 🧑🏽‍🚀 "), .emoji("🧑🏽‍🚀"))
        XCTAssertEqual(catalog.resolve("👨‍👨‍👧‍👦"), .emoji("👨‍👨‍👧‍👦"))
        XCTAssertEqual(catalog.resolve("🚀"), .emoji("🚀"))
        XCTAssertEqual(catalog.resolve("RocketIcon"), .phosphor("rocket"))
        XCTAssertEqual(catalog.resolve("User_Circle"), .phosphor("user-circle"))
        XCTAssertEqual(catalog.resolve("  project "), .phosphor("folder-open"))
        XCTAssertEqual(catalog.resolve("note"), .phosphor("file-text"))
        for raw in [nil, "", "1", "unknown", "🚀🚀", ":rocket:", "file:///tmp/rocket"] {
            XCTAssertNil(catalog.resolve(raw))
        }
    }

    func testURLIconsRemainInertUntilFetchAndOnlyAllowReaderSafeTargets() throws {
        let catalog = NoteIconCatalog(names: ["rocket"])
        let raw = "https://example.test/rocket.png"
        let remote = try XCTUnwrap(RemotePicture(raw))
        XCTAssertEqual(catalog.resolve(raw), .remote(remote))
        for value in ["http://example.test/rocket.png", "https://user@example.test/rocket", "file:///icon"] {
            XCTAssertNil(catalog.resolve(value))
            XCTAssertEqual(NoteIconValue.clean(value), value)
        }
    }

    func testEditorMeasureMatchesTheCenteredNormalColumnAndWideGutters() {
        let regular = NoteMeasure(width: .normal, available: 1200, compact: false)
        XCTAssertEqual(regular.column, 820)
        XCTAssertEqual(regular.inset, 40)
        let compact = NoteMeasure(width: .normal, available: 393, compact: true)
        XCTAssertEqual(compact.column, 393)
        XCTAssertEqual(compact.inset, 24)
        let wide = NoteMeasure(width: .wide, available: 1200, compact: false)
        XCTAssertEqual(wide.column, 1200)
        XCTAssertEqual(wide.inset, 48)
        XCTAssertEqual(NoteMeasure(width: .wide, available: 393, compact: true).inset, 16)
        XCTAssertEqual(NoteMeasure(width: .wide, available: 2400, compact: false).inset, 72)
    }

    func testWideEditorHasMoreRoomThanNormalAcrossPhoneAndTabletPanes() {
        for available in stride(from: CGFloat(320), through: 1400, by: 4) {
            for compact in [true, false] {
                let normal = NoteMeasure(width: .normal, available: available, compact: compact)
                let wide = NoteMeasure(width: .wide, available: available, compact: compact)
                let extra = wide.column - 2 * wide.inset - (normal.column - 2 * normal.inset)
                XCTAssertGreaterThanOrEqual(extra, 12, "Width \(available), compact \(compact)")
            }
        }
    }

    func testWidthPickerDistinguishesInheritedAndExplicitChoicesAndProtectsUnknownData() throws {
        let options = try VaultListPreferences(source: #"{"defaultNoteWidth":"wide"}"#)
        let inherited = note("status: Active")
        XCTAssertFalse(inherited.canSetWidth(nil))
        XCTAssertTrue(inherited.canSetWidth(.wide))
        let pinned = note("Width: ' WIDE '")
        XCTAssertFalse(pinned.canSetWidth(.wide))
        XCTAssertTrue(pinned.canSetWidth(nil))
        let cleared = try note(source: pinned.setting("_width", to: nil))
        XCTAssertNil(cleared.noteWidth)
        XCTAssertEqual(cleared.resolvedWidth(in: options), .wide)
        XCTAssertEqual(cleared.resolvedWidth(in: VaultListPreferences()), .normal)
        for header in ["_width: [wide]", "_width: {custom: 2}", "_width: ["] {
            XCTAssertFalse(note(header).canSetWidth(.normal))
            XCTAssertFalse(note(header).canSetWidth(nil))
        }
        XCTAssertFalse(note("_width: expanded").canSetWidth(nil))
    }

    func testRawAppearanceWaitsForCompositionAndAnExactSourceMatch() {
        let pinned = note("_width: wide\nlabel: Café")
        XCTAssertTrue(pinned.allowsRawAppearanceEdit(pinned.source, marked: false))
        XCTAssertFalse(pinned.allowsRawAppearanceEdit(pinned.source, marked: true))
        let changed = pinned.source.replacingOccurrences(of: "wide", with: "normal")
        XCTAssertFalse(pinned.allowsRawAppearanceEdit(changed, marked: false))
        XCTAssertFalse(pinned.allowsRawAppearanceEdit(pinned.source.decomposedStringWithCanonicalMapping,
                                                     marked: false))
    }

    func testWidthEventOnlyRecordsTheChoice() {
        XCTAssertEqual(TelemetryEvent.noteWidth(nil).name, "mobile_note_width_changed")
        XCTAssertEqual(TelemetryEvent.noteWidth(nil).values, ["width": "default"])
        XCTAssertEqual(TelemetryEvent.noteWidth(.normal).values, ["width": "normal"])
        XCTAssertEqual(TelemetryEvent.noteWidth(.wide).values, ["width": "wide"])
    }

    private func note(_ yaml: String) -> Note {
        note(source: "---\n" + yaml + "\n---\n# Example\n")
    }

    private func note(source: String) -> Note {
        Note(path: "Example.md", source: source, modified: .distantPast)
    }
}
