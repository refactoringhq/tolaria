import XCTest
@testable import TolariaCore

final class StartupPreviewTests: XCTestCase {
    private let home = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    private let fixed = Date(timeIntervalSince1970: 1_755_000_000)

    override func tearDownWithError() throws {
        if FileManager.default.fileExists(atPath: home.path) { try FileManager.default.removeItem(at: home) }
        try super.tearDownWithError()
    }

    private func vault(_ id: String, directory: String = "Sample") -> Vault {
        Vault(id: id, label: "Sample", alias: nil,
              root: home.appendingPathComponent("Documents/Local Vaults/" + directory), repositoryURL: nil)
    }

    private func item(_ path: String, prefix: String = "") -> Note {
        Note(path: path, source: prefix + "# Morning\n\nPrivate text that must not be cached", modified: fixed)
    }

    func testReadOnlyPreviewHasNoBodyAndIsBoundToRegisteredVaultOnly() throws {
        let start = vault("trial")
        let cache = StartupCache(home: home)
        XCTAssertNil(cache.read(start))
        let library = Library(notes: [item("journal.md"), item("hidden.md", prefix: "---\n_archived: true\n---\n")])
        try cache.save(StartupPreview(vault: start, library: library))
        let result = try XCTUnwrap(cache.read(start))
        XCTAssertEqual(result.rows(in: .inbox).map(\.path), ["journal.md"])
        XCTAssertEqual(result.rows(in: .all).map(\.title), ["Morning"])
        XCTAssertEqual(result.rows(in: .archive).map(\.path), ["hidden.md"])
        XCTAssertNil(cache.read(vault("unrelated")))
        XCTAssertNil(cache.read(vault("trial", directory: "Renamed")))
        let bytes = try Data(contentsOf: cache.url)
        XCTAssertNil(bytes.range(of: Data("Private text".utf8)))
        try Data("damaged".utf8).write(to: cache.url)
        XCTAssertNil(cache.read(start))
    }

    func testOnlyMatchingFreshSelectionCanOpenAndTheRequestIsConsumedOnce() {
        let start = vault("trial")
        let library = Library(notes: [item("one.md"), item("two.md")])
        var preview = StartupPreview(vault: start, library: library)
        preview.request = .open("one.md")
        XCTAssertEqual(preview.consume(for: start, fresh: library), .open("one.md"))
        XCTAssertNil(preview.consume(for: start, fresh: library))
        preview.request = .open("two.md")
        XCTAssertEqual(preview.consume(for: start, fresh: Library(notes: [])), .missing)
        preview.request = .create
        XCTAssertNil(preview.consume(for: vault("another"), fresh: library))
        XCTAssertNil(preview.consume(for: start, fresh: library))
        preview.request = .create
        XCTAssertEqual(preview.consume(for: start, fresh: library), .create)
    }

    func testPreviewCarriesLocalBadgesWithoutCachingPicturesOrDocumentContent() throws {
        let start = vault("trial")
        let cache = StartupCache(home: home)
        let badge = Note(path: "Types/Meeting.md",
                         source: "---\ntype: Type\n_icon: calendar-blank\ncolor: orange\n---\n# Meeting",
                         modified: fixed)
        let fields = "---\ntype: Meeting\n_favorite: true\n_icon: https://example.com/picture.png\n---\n"
        let meeting = item("today.md", prefix: fields)
        try cache.save(StartupPreview(vault: start, library: Library(notes: [badge, meeting])))
        let preview = try XCTUnwrap(cache.read(start))
        let row = try XCTUnwrap(preview.rows(in: .inbox).first)
        XCTAssertEqual(row.badge?.type, "Meeting")
        XCTAssertEqual(row.badge?.symbol, "calendar-blank")
        XCTAssertEqual(row.badge?.color, "orange")
        XCTAssertEqual(row.badge?.favorite, true)
        XCTAssertNil(row.badge?.custom)
        let bytes = try Data(contentsOf: cache.url)
        XCTAssertNil(bytes.range(of: Data("example.com".utf8)))
        XCTAssertNil(bytes.range(of: Data("Private text".utf8)))
    }

    func testFirstPreviewActionWinsUntilTheWorkspaceIsReady() {
        let start = vault("trial")
        let library = Library(notes: [item("journal.md")])
        var preview = StartupPreview(vault: start, library: library)
        preview.enqueue(.open("journal.md"))
        preview.enqueue(.create)
        preview.enqueue(.search)
        XCTAssertEqual(preview.consume(for: start, fresh: library), .open("journal.md"))
        XCTAssertNil(preview.consume(for: start, fresh: library))
    }

    func testOlderPreviewStillListsTitlesWithoutBadges() throws {
        let start = vault("trial")
        let cache = StartupCache(home: home)
        let journal = item("journal.md")
        try cache.save(StartupPreview(vault: start, library: Library(notes: [journal])))
        let data = try Data(contentsOf: cache.url)
        var legacy = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        var items = try XCTUnwrap(legacy["notes"] as? [[String: Any]])
        items[0].removeValue(forKey: "badge")
        legacy["notes"] = items
        try JSONSerialization.data(withJSONObject: legacy).write(to: cache.url)
        let first = try XCTUnwrap(cache.read(start)?.rows(in: .inbox).first)
        XCTAssertEqual(first.title, journal.title)
        XCTAssertNil(first.badge)
    }

    func testSearchIsConsumedOnceForThePreparedVaultAndNeverSaved() throws {
        let start = vault("trial")
        let cache = StartupCache(home: home)
        let library = Library(notes: [item("journal.md")])
        var preview = StartupPreview(vault: start, library: library)
        preview.request = .search
        try cache.save(preview)
        XCTAssertNil(try XCTUnwrap(cache.read(start)).request)
        XCTAssertEqual(preview.consume(for: start, fresh: library), .search)
        XCTAssertNil(preview.consume(for: start, fresh: library))
        preview.request = .search
        XCTAssertNil(preview.consume(for: vault("another"), fresh: library))
    }

    func testPendingActionCannotBeRestoredFromDisk() throws {
        let start = vault("trial")
        let cache = StartupCache(home: home)
        var preview = StartupPreview(vault: start, library: Library(notes: []))
        preview.request = .create
        try cache.save(preview)
        let result = try XCTUnwrap(cache.read(start))
        XCTAssertNil(result.request)
        XCTAssertEqual(result.scope, .all)
    }
}
