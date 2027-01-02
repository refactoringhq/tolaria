import XCTest
@testable import TolariaCore

final class CollectionBaseVaultTests: XCTestCase {
    @MainActor
    func testOpeningAReadOnlyBaseAndItsOriginalNoteAfterRelaunch() async throws {
        let suite = "CollectionBaseVaultTests." + UUID().uuidString
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { store.removePersistentDomain(forName: suite) }
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let definition = "views:\n  - type: table\n    order: [note.status]\n"
        let content = "# Read this"
        try fixture.save("Books/Reading.base", definition)
        try fixture.save("Book.md", content)
        let first = try await CollectionBases.load(true, defaults: store, current: { true }, read: {
            try await fixture.disk.snapshot(basesEnabled: $0)
        })
        let reopened = try XCTUnwrap(UserDefaults(suiteName: suite))
        let disk = VaultDisk(root: fixture.root, home: fixture.home)
        let second = try await disk.snapshot(basesEnabled: reopened.bool(forKey: "ff_obsidian_bases"))
        for snapshot in [first, second] {
            let view = try XCTUnwrap(SavedView.read(from: snapshot.files).first)
            XCTAssertFalse(view.editable)
            XCTAssertEqual(view.destination(uniqueName: true), .view("Books/Reading.base"))
            let book = Note(path: "Book.md", source: content, modified: Date())
            let match = try XCTUnwrap(view.rows(in: Library(notes: [book])).first)
            let original = try await disk.read(match.path)
            XCTAssertEqual(original, content)
        }
        XCTAssertEqual(try fixture.bytes("Books/Reading.base"), Data(definition.utf8))
        XCTAssertEqual(try fixture.bytes("Book.md"), Data(content.utf8))
    }
}
