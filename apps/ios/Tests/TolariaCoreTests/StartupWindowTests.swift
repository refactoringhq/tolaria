import XCTest
@testable import TolariaCore

final class StartupWindowTests: XCTestCase {
    func testOlderInboxSurvivesLargeArchiveOnRelaunch() throws {
        let home = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: home) }
        let vault = Vault(id: "test", label: "Test", alias: nil,
                          root: home.appendingPathComponent("Documents/Local Vaults/Test"), repositoryURL: nil)
        let cache = StartupCache(home: home)
        let archived = (0..<10_000).map { index in
            Note(path: "Old/\(index).md", source: "---\n_archived: true\n---\n# Old",
                 modified: Date(timeIntervalSince1970: Double(index)))
        }
        let inbox = (0..<60).map { index in
            Note(path: "Inbox/\(index).md", source: "# Waiting\n\nPrivate body",
                 modified: Date(timeIntervalSince1970: Double(-index - 1)))
        }
        let library = Library(notes: archived + inbox)
        try cache.save(StartupPreview(vault: vault, library: library))
        var preview = try XCTUnwrap(cache.read(vault))
        XCTAssertEqual(preview.scope, .inbox)
        for scope in [CollectionScope.inbox, .all, .archive] {
            XCTAssertEqual(preview.primaryCount(in: scope), library.members(of: scope).count)
            let first = LibraryWindow().limit
            let cached = preview.rows(in: scope).prefix(first)
            let live = library.members(of: scope).prefix(first)
            XCTAssertEqual(cached.map(\.path), live.map(\.path))
        }
        let retained = preview.rows(in: .all) + preview.rows(in: .archive)
        XCTAssertEqual(retained.count, 10_000)
        XCTAssertEqual(Set(retained.map(\.path)).count, retained.count)
        XCTAssertNil(try Data(contentsOf: cache.url).range(of: Data("Private body".utf8)))
        let path = try XCTUnwrap(preview.rows(in: .inbox).first?.path)
        preview.enqueue(.open(path))
        XCTAssertEqual(preview.consume(for: vault, fresh: library), .open(path))
    }
}
