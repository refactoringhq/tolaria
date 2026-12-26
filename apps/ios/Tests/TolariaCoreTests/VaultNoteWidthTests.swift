import XCTest
@testable import TolariaCore

final class VaultNoteWidthTests: XCTestCase {
    func testReopeningPreservesListsAndUnknownJSONOutsideTheWidth() throws {
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let source = """
        {"inbox":{"noteListProperties":["status"]},
         "defaultNoteWidth":" Wide ", "future": {"exact":1234567890123456789012345,"unused":[1,2]},
         "property_display_modes":{"Website":"url"}}
        """
        let filename = VaultListStore.filename(fixture.root.absoluteString)
        let path = "Documents/.tolaria-mobile-config/" + filename
        try fixture.write(source, to: path)
        let original = try store.read()
        let saved = try store.save(defaultNoteWidth: .normal, replacing: original)
        let reopened = try store.read()
        XCTAssertEqual(reopened.defaultNoteWidth, .normal)
        XCTAssertEqual(reopened.fields(for: .inbox), ["status"])
        XCTAssertEqual(saved.displayModes, ["Website": .url])
        XCTAssertEqual(reopened.source, source.replacingOccurrences(of: " Wide ", with: "normal"))
        var inbox = reopened.draft(for: .inbox)
        inbox.fields = ["tags"]
        try store.save(inbox, replacing: reopened)
        XCTAssertEqual(try store.read().defaultNoteWidth, .normal)
        XCTAssertThrowsError(try store.save(defaultNoteWidth: .wide, replacing: saved))
    }

    func testUnchangedSettingsSkipAtomicReplacementAndKeepWhitespace() throws {
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let source = #"{"defaultNoteWidth" : " WIDE "}"#
        let filename = VaultListStore.filename(fixture.root.absoluteString)
        let path = "Documents/.tolaria-mobile-config/" + filename
        try fixture.write(source, to: path)
        let file = fixture.home.appending(path: path)
        let manager = FileManager.default
        let date = Date(timeIntervalSince1970: 1_000)
        try manager.setAttributes([.modificationDate: date], ofItemAtPath: file.path)
        let saved = try store.save(defaultNoteWidth: .wide, replacing: store.read())
        XCTAssertEqual(saved.source, source)
        let attributes = try manager.attributesOfItem(atPath: file.path)
        XCTAssertEqual(attributes[.modificationDate] as? Date, date)
    }

    func testPerVaultIsolationAndRefusalToOverwriteFutureObjects() throws {
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let empty = try store.read()
        XCTAssertNil(empty.defaultNoteWidth)
        let saved = try store.save(defaultNoteWidth: .wide, replacing: empty)
        XCTAssertEqual(try store.read().defaultNoteWidth, .wide)
        XCTAssertEqual(saved.source, #"{"defaultNoteWidth":"wide"}"#)
        let other = VaultListStore(home: fixture.home, root: fixture.root.appending(path: "other"))
        XCTAssertNil(try other.read().defaultNoteWidth)
        XCTAssertThrowsError(try other.save(defaultNoteWidth: .normal, replacing: saved))
        let custom = try VaultListPreferences(source: #"{"defaultNoteWidth":{"columns":2}}"#)
        XCTAssertNil(custom.defaultNoteWidth)
        XCTAssertThrowsError(try custom.applying(defaultNoteWidth: .wide))
        let nullable = try VaultListPreferences(source: #"{"defaultNoteWidth":null}"#)
        XCTAssertEqual(try nullable.applying(defaultNoteWidth: .wide).defaultNoteWidth, .wide)
    }
}
