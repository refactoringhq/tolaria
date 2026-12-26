import XCTest
@testable import TolariaCore

final class StartupBindingTests: XCTestCase {
    private let config = "Documents/.tolaria-mobile-config/"
    private let travel = "Documents/Git Vaults/travel"
    private let data = #"{"defaultNoteWidth":"wide","future":{"count":12345678901234567890123}}"#

    func testUnopenedVaultKeepsItsOriginalSettingsThroughTwoContainerMoves() async throws {
        let start = try fixture()
        let prior = filename(start)
        try start.write(data, to: prior)
        let root = start.home.appending(path: travel)
        let recovery = try managedWorkspaceText(root.absoluteString, home: start.home)
        let record = #"{"version":1,"path":"Created.md","content":"YWJj","identifier":null,"before":null}"#
        let parent = recovery.journal.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: parent, withIntermediateDirectories: true)
        try Data(record.utf8).write(to: recovery.journal)
        let current = try await start.store.start()
        XCTAssertEqual(try Data(contentsOf: recovery.journal), Data(record.utf8))
        XCTAssertEqual(current.active?.id, "desk")
        let next = try copy(start)
        _ = try await next.store.start()
        XCTAssertFalse(FileManager.default.fileExists(atPath: next.home.appending(path: filename(next)).path))
        let moved = try copy(next)
        let catalog = try await moved.store.start()
        let inactive = try XCTUnwrap(catalog.vaults.first { $0.id == "travel" })
        let value = try VaultListStore(home: moved.home, root: inactive.root).read()
        XCTAssertEqual(value.bytes, Data(data.utf8))
        XCTAssertEqual(value.defaultNoteWidth, .wide)
        XCTAssertEqual(try Data(contentsOf: moved.home.appending(path: prior)), Data(data.utf8))
        XCTAssertFalse(FileManager.default.fileExists(atPath: inactive.root.appending(path: "Created.md").path))
    }

    func testCatalogEntriesSharingSettingsNamesCannotClaimOrReplaceThem() async throws {
        let start = try fixture()
        let catalog = """
        {"vaults":[],"activeLocalId":"desk","localVaults":[
        {"id":"desk","label":"Desk","directory":"Local Vaults/desk"},
        {"id":"other","label":"Second","directory":"Local Vaults/desk"}]}
        """
        try start.write(catalog, to: start.catalog)
        let root = start.home.appendingPathComponent("Documents/Local Vaults/desk", isDirectory: true)
        let file = config + VaultListStore.filename(root.absoluteString)
        try start.write(data, to: file)
        let library = try await start.store.start()
        XCTAssertEqual(library.vaults.count, 2)
        for vault in library.vaults {
            let store = VaultListStore(home: start.home, root: vault.root)
            XCTAssertThrowsError(try store.read())
        }
        XCTAssertEqual(try Data(contentsOf: start.home.appending(path: file)), Data(data.utf8))
    }

    func testAmbiguousInactiveFilesAreNeverAssignedOrRewritten() async throws {
        let start = try fixture()
        let bare = filename(start, slash: false)
        let directory = filename(start)
        try start.write(data, to: directory)
        try start.write("{}", to: bare)
        let current = try await start.store.start()
        XCTAssertEqual(current.active?.id, "desk")
        let moved = try copy(start)
        let store = VaultListStore(home: moved.home, root: moved.home.appending(path: travel))
        XCTAssertNil(try store.read().source)
        XCTAssertEqual(try Data(contentsOf: moved.home.appending(path: directory)), Data(data.utf8))
        XCTAssertEqual(try Data(contentsOf: moved.home.appending(path: bare)), Data("{}".utf8))
    }

    private func fixture() throws -> VaultStorageFixture {
        let start = try VaultStorageFixture(self)
        let catalog = """
        {"vaults":[{"id":"travel","label":"Travel","repositoryUrl":"https://github.com/x/y"}],
        "localVaults":[{"id":"desk","label":"Desk","directory":"Local Vaults/desk"}],"activeLocalId":"desk"}
        """
        try start.write(catalog, to: start.catalog)
        try start.write("Desk", to: "Documents/Local Vaults/desk/Plan.md")
        try start.write("ref: refs/heads/main\n", to: travel + "/.git/HEAD")
        return start
    }

    private func filename(_ start: VaultStorageFixture, slash: Bool = true) -> String {
        let root = start.home.appendingPathComponent(travel, isDirectory: slash)
        return config + VaultListStore.filename(root.absoluteString)
    }

    private func copy(_ start: VaultStorageFixture) throws -> VaultStorageFixture {
        let next = try VaultStorageFixture(self)
        try FileManager.default.copyItem(at: start.home.appending(path: "Documents"),
                                         to: next.home.appending(path: "Documents"))
        return next
    }
}
