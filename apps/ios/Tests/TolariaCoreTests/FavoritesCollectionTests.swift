import XCTest
@testable import TolariaCore

final class FavoritesCollectionTests: XCTestCase {
    private let vault = "test"

    private func starred(_ index: Int, archived: Bool = false) -> Note {
        let fields = "_favorite: true\n_favorite_index: \(index)\n_archived: \(archived)"
        return Note(path: "Star \(index).md", source: "---\n\(fields)\n---\n# Star \(index)",
                    modified: Date(timeIntervalSince1970: Double(index)))
    }

    func testAllFavoritesAppearInSavedOrderAndSupportScopedFiltering() {
        let notes = (1...12).map { starred($0) }
        let ordinary = Note(path: "Ordinary.md", source: "# Star 123", modified: .distantFuture)
        let library = Library(notes: notes + [ordinary, starred(13, archived: true)])
        let rows = library.members(of: .favorites)
        XCTAssertEqual(rows, notes)
        XCTAssertEqual(library.sidebarCounts[.favorites], 12)
        let matches = CollectionFilter("star 1").filter(rows, in: library) { _ in [] }
        XCTAssertEqual(matches, [notes[0], notes[9], notes[10], notes[11]])
    }

    func testBadgeTracksChangesToTheSamePathWithoutMutatingPriorSnapshots() {
        let note = starred(1)
        let initial = Library(notes: [note])
        let archived = initial.replacing(starred(1, archived: true))
        let restored = archived.replacing(note)
        XCTAssertEqual(initial.sidebarCounts[.favorites], 1)
        XCTAssertEqual(archived.sidebarCounts[.favorites], 0)
        XCTAssertEqual(restored.members(of: .favorites), [note])
        XCTAssertEqual(restored.removing(note).sidebarCounts[.favorites], 0)
    }

    func testPendingStarsRemovalsAndRollbacksAgreeWithTheBadgeAndRetainOriginalBytes() {
        let notes = (1...3).map { starred($0) }
        let ordinary = Note(path: "Ordinary.md", source: "# Ordinary", modified: .distantFuture)
        let library = Library(notes: notes + [ordinary])
        let edits: [ListEdit] = [
            .flag(FlagEdit(vault: vault, note: ordinary, key: "_favorite", enabled: true)),
            .flag(FlagEdit(vault: vault, note: notes[0], key: "_favorite", enabled: false)),
            .bulk(ListAdmission(vault: vault, notes: [notes[1]]), .archive),
            .delete(ListAdmission(vault: vault, notes: [notes[2]]))
        ]
        let pending = ListProjection(edits, vault: vault, library: library)
        XCTAssertEqual(pending.count(in: .favorites, library: library), 1)
        XCTAssertEqual(pending.favorites(in: library), [ordinary])
        XCTAssertEqual(pending.favorites(in: library).first?.source, "# Ordinary")
        let rolledBack = ListProjection([], vault: vault, library: library)
        XCTAssertEqual(rolledBack.count(in: .favorites, library: library), notes.count)
        XCTAssertEqual(rolledBack.favorites(in: library), notes)
    }

    func testStartupRestoresTheFavoritesListAndItsOrderFromDisplayDataOnly() throws {
        let notes = [starred(2), starred(11), starred(40)]
        let library = Library(notes: notes + [starred(3, archived: true)])
        let source = Vault(id: vault, label: "Test", alias: nil,
                           root: FileManager.default.temporaryDirectory, repositoryURL: nil)
        let data = try JSONEncoder().encode(StartupPreview(vault: source, library: library))
        let preview = try JSONDecoder().decode(StartupPreview.self, from: data)
        XCTAssertEqual(preview.rows(in: .favorites).map(\.path), notes.map(\.path))
        XCTAssertNil(data.range(of: Data("_favorite_index".utf8)))
        XCTAssertTrue(StartupPreview.canResume(.favorites, folders: [], types: TypeCollection(notes: [])))
    }

    func testStartupKeepsTheFirstFavoriteWindowWhenAllStarsAreOlderThanTheCacheLimit() {
        let favorites = (1...60).map { starred($0) }
        let recent = (0..<10_000).map { Note(path: "Today/\($0).md", source: "# Today", modified: .distantFuture) }
        let library = Library(notes: recent + favorites)
        let source = Vault(id: vault, label: "Test", alias: nil,
                           root: FileManager.default.temporaryDirectory, repositoryURL: nil)
        let preview = StartupPreview(vault: source, library: library)
        let window = LibraryWindow().limit
        XCTAssertEqual(preview.primaryCount(in: .favorites), favorites.count)
        XCTAssertEqual(preview.rows(in: .favorites).prefix(window).map(\.path), favorites.prefix(window).map(\.path))
    }
}
