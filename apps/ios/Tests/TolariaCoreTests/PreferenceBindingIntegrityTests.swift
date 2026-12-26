import XCTest
@testable import TolariaCore

final class PreferenceBindingIntegrityTests: XCTestCase {
    private let config = "Documents/.tolaria-mobile-config/"
    private let desk = "Documents/Local Vaults/desk"
    private let travel = "Documents/Git Vaults/travel"
    private let wide = #"{"defaultNoteWidth":"wide"}"#

    func testMissingRegisteredFileCannotBecomeAnEmptyEditableDocument() throws {
        let start = try VaultStorageFixture(self)
        let store = VaultListStore(home: start.home, root: start.root)
        let original = filename(start, path: desk)
        try start.write(wide, to: original)
        let registered = try store.read()
        let binding = try index(start)
        let file = start.home.appending(path: original)
        try FileManager.default.removeItem(at: file)
        XCTAssertThrowsError(try store.read())
        XCTAssertThrowsError(try store.save(defaultNoteWidth: .normal, replacing: registered))
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
        XCTAssertEqual(try index(start), binding)
        try start.write(wide, to: original)
        XCTAssertEqual(try store.read().defaultNoteWidth, .wide)
    }

    func testAlternateSlashVariantCannotTakeOverAfterRegistration() throws {
        let start = try VaultStorageFixture(self)
        let store = VaultListStore(home: start.home, root: start.root)
        let original = filename(start, path: desk, slash: false)
        try start.write(wide, to: original)
        let previous = try store.read()
        let binding = try index(start)
        let alternate = filename(start, path: desk)
        try FileManager.default.removeItem(at: start.home.appending(path: original))
        try start.write(wide, to: alternate)
        XCTAssertThrowsError(try store.save(defaultNoteWidth: .normal, replacing: previous))
        XCTAssertThrowsError(try store.read())
        XCTAssertEqual(try index(start), binding)
        XCTAssertEqual(try Data(contentsOf: start.home.appending(path: alternate)), Data(wide.utf8))
    }

    func testUnopenedCorruptFileCanBeRepairedAfterContainerMove() async throws {
        let start = try VaultStorageFixture(self)
        let catalog = """
        {"vaults":[{"id":"travel","label":"Travel","repositoryUrl":"https://github.com/x/y"}],
        "localVaults":[{"id":"desk","label":"Desk","directory":"Local Vaults/desk"}],"activeLocalId":"desk"}
        """
        try start.write(catalog, to: start.catalog)
        try start.write("Desk", to: desk + "/Note.md")
        try start.write("ref: refs/heads/main\n", to: travel + "/.git/HEAD")
        let prior = filename(start, path: travel)
        try start.write("{unfinished", to: prior)
        let library = try await start.store.start()
        XCTAssertEqual(library.active?.id, "desk")
        let moved = try VaultStorageFixture(self)
        try FileManager.default.copyItem(
            at: start.home.appending(path: "Documents"), to: moved.home.appending(path: "Documents")
        )
        let next = try await moved.store.start()
        XCTAssertEqual(next.active?.id, "desk")
        let vault = try XCTUnwrap(next.vaults.first { $0.id == "travel" })
        let store = VaultListStore(home: moved.home, root: vault.root)
        XCTAssertThrowsError(try store.read())
        let destination = moved.home.appending(path: filename(moved, path: travel))
        XCTAssertFalse(FileManager.default.fileExists(atPath: destination.path))
        XCTAssertEqual(try Data(contentsOf: moved.home.appending(path: prior)), Data("{unfinished".utf8))
        try moved.write(wide, to: prior)
        XCTAssertEqual(try store.read().defaultNoteWidth, .wide)
        XCTAssertEqual(try Data(contentsOf: destination), Data(wide.utf8))
    }

    private func filename(_ fixture: VaultStorageFixture, path: String, slash: Bool = true) -> String {
        let root = fixture.home.appendingPathComponent(path, isDirectory: slash)
        return config + VaultListStore.filename(root.absoluteString)
    }

    private func index(_ fixture: VaultStorageFixture) throws -> Data {
        try Data(contentsOf: fixture.home.appending(path: config + "list-settings-index-v1.json"))
    }
}
