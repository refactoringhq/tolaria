import XCTest
@testable import TolariaCore

final class VaultListPreferencesTests: XCTestCase {
    func testVisibilityDefaultsAndFileCategoriesMatchMobile() throws {
        let baseline = VaultListPreferences()
        XCTAssertFalse(baseline.files.includes("File.jpg"))
        XCTAssertFalse(baseline.files.includes("File.pdf"))
        XCTAssertFalse(baseline.files.includes("File.txt"))
        let source = #"{"allNotes":{"fileVisibility":{"images":1,"pdfs":true,"unsupported":false}}}"#
        let prefs = try VaultListPreferences(source: source)
        XCTAssertTrue(prefs.files.includes("Sub/File.PDF"))
        XCTAssertFalse(prefs.files.includes("File.jpg"))
        var files = prefs.files
        files.pdfs = false
        files.images = true
        for ext in ["apng", "avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "svg", "tif", "tiff", "webp"] {
            XCTAssertTrue(files.includes("attachments/File." + ext))
        }
        XCTAssertFalse(files.includes("paper.pdf"))
        files.unsupported = true
        XCTAssertTrue(files.includes("Project/code.swift"))
        XCTAssertFalse(files.includes("attachments/draft.md"))
        XCTAssertFalse(files.includes("draft.markdown"))
        XCTAssertFalse(files.includes("../Secret"))
    }

    func testInboxAndAllNotesOverridesRoundTripIndependently() throws {
        let source = """
        {"inbox":{"explicitOrganization":true,"noteListProperties":["status"]},
         "allNotes":{"fileVisibility":{"images":true,"future":"kept"},"noteListProperties":["tags"]},
         "defaultNoteWidth":"wide","other":{"exact":1234567890123456789012345,"unused":[1,2]},
         "property_display_modes":{"Website":"url","Empty":"text","Unknown":"rating"}}
        """
        let start = try VaultListPreferences(source: source)
        var inbox = start.draft(for: .inbox)
        inbox.fields = []
        let reset = try start.applying(inbox)
        XCTAssertTrue(reset.fields(for: .inbox).isEmpty)
        XCTAssertEqual(reset.fields(for: .all), ["tags"])
        XCTAssertTrue(reset.files.images)
        var all = reset.draft(for: .all)
        all.fields = [" status ", "belongs_to", "Status", ""]
        all.files.pdfs = true
        let serialized = try XCTUnwrap(try reset.applying(all).source)
        let reopened = try VaultListPreferences(source: serialized)
        XCTAssertEqual(reopened.fields(for: .all), ["status", "belongs_to"])
        XCTAssertEqual(reopened.fields(for: .type("Person")), [])
        XCTAssertTrue(reopened.files.images && reopened.files.pdfs)
        XCTAssertTrue(serialized.contains(#""noteListProperties":null"#))
        XCTAssertTrue(serialized.contains(#""explicitOrganization":true"#))
        XCTAssertTrue(serialized.contains(#""exact":1234567890123456789012345"#))
        XCTAssertTrue(serialized.contains(#""future":"kept""#))
        XCTAssertTrue(serialized.contains(#""Unknown":"rating""#))
        XCTAssertEqual(reopened.displayModes, ["Website": .url])
    }

    func testUnrecognizedContentDoesNotGetReplaced() throws {
        XCTAssertThrowsError(try VaultListPreferences(source: "{broken"))
        XCTAssertThrowsError(try VaultListPreferences(source: #"{"inbox":{},"inbox":{}}"#))
        let prefs = try VaultListPreferences(source: #"{"allNotes":["future"],"inbox":{"noteListProperties":["a",1]}}"#)
        var all = prefs.draft(for: .all)
        all.files.images = true
        XCTAssertThrowsError(try prefs.applying(all))
        var inbox = prefs.draft(for: .inbox)
        inbox.fields = ["status"]
        XCTAssertThrowsError(try prefs.applying(inbox))
        XCTAssertThrowsError(try prefs.applying(prefs.draft(for: .folder("Test"))))
    }

    func testUnknownVisibilityValueSurvivesSiblingChangeAndBlocksReplacement() throws {
        let source = #"{"allNotes":{"fileVisibility":{"images":{"future":1},"unsupported":true}}}"#
        let prefs = try VaultListPreferences(source: source)
        var draft = prefs.draft(for: .all)
        draft.files.pdfs = true
        let changed = try prefs.applying(draft)
        XCTAssertTrue(changed.source?.contains(#""images":{"future":1}"#) == true)
        XCTAssertTrue(changed.files.unsupported)
        draft.files.images = true
        XCTAssertThrowsError(try changed.applying(draft))
    }

    func testUsesMobileUTF16FilenameAndRetainsVaultIsolation() throws {
        XCTAssertEqual(VaultListStore.filename("file:///var/mobile/Containers/Docs/Local%20Vaults/old/"),
                       "vault-15y3qg8.json")
        XCTAssertEqual(VaultListStore.filename("file:///Users/山/🪴/"), "vault-1n5zj6u.json")
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let original = try store.read()
        var draft = original.draft(for: .all)
        draft.fields = ["tags"]
        draft.files.unsupported = true
        let saved = try store.save(draft, replacing: original)
        XCTAssertTrue(try store.read().files.unsupported)
        XCTAssertEqual(try store.read().fields(for: .all), ["tags"])
        XCTAssertThrowsError(try store.save(draft, replacing: original))
        let other = VaultListStore(home: fixture.home, root: fixture.root.appending(path: "other"))
        XCTAssertEqual(try other.read().fields(for: .all), [])
        XCTAssertThrowsError(try other.save(draft, replacing: saved))
    }

    func testExistingNonTrailingSlashFileSurvivesAStaleSave() throws {
        let fixture = try VaultStorageFixture(self)
        let store = VaultListStore(home: fixture.home, root: fixture.root)
        let name = VaultListStore.filename(fixture.root.absoluteString)
        let path = "Documents/.tolaria-mobile-config/" + name
        try fixture.write(#"{"inbox":{"noteListProperties":["tags"]}}"#, to: path)
        let old = try store.read()
        XCTAssertEqual(old.fields(for: .inbox), ["tags"])
        var change = old.draft(for: .inbox)
        change.fields = ["title"]
        try fixture.write(#"{"inbox":{"noteListProperties":["status"]}}"#, to: path)
        XCTAssertThrowsError(try store.save(change, replacing: old))
        XCTAssertEqual(try store.read().fields(for: .inbox), ["status"])
    }
}
