import XCTest
@testable import TolariaCore

final class ListProjectionTests: XCTestCase {
    let first = Note(path: "A.md", source: "# One", modified: .distantPast)
    let second = Note(path: "B.md", source: "# Two", modified: .distantPast)
    let vault = "coast"
    var library: Library { Library(notes: [first, second]) }

    func testRollingBackOneOperationKeepsLaterRowsAndNeverMutatesTheEditorSource() {
        let organize = flag(first, "_organized")
        let star = flag(second, "_favorite")
        let both = showing([organize, star])
        XCTAssertEqual(both.visible(library.notes, in: .inbox), [second])
        XCTAssertEqual(both.favorites(in: library), [second])
        let rolledBack = showing([star])
        XCTAssertEqual(rolledBack.visible(library.notes, in: .inbox), library.notes)
        XCTAssertEqual(rolledBack.favorites(in: library), [second])
        XCTAssertFalse(rolledBack.state(of: first).organized)
        XCTAssertFalse(second.favorite)
        XCTAssertEqual(second.source, "# Two")
    }

    func testLaterToggleWinsEvenWhenTheEarlierIntentFails() {
        let add = flag(first, "_favorite")
        let remove = flag(first, "_favorite", false)
        XCTAssertTrue(showing([add]).state(of: first).favorite)
        XCTAssertFalse(showing([add, remove]).state(of: first).favorite)
        XCTAssertFalse(showing([remove]).state(of: first).favorite)
        XCTAssertTrue(showing([add, remove, add]).state(of: first).favorite)
    }

    func testPendingBatchIsInvalidWhenOneOriginalChangesOrTheVaultSwitches() {
        let batch = ListAdmission(vault: vault, notes: [first, second])
        let remove = ListEdit.delete(batch)
        XCTAssertTrue(showing([remove]).visible(library.notes, in: .all).isEmpty)
        let updated = library.replacing(second.revised(source: "# Two\n", modified: .now))
        let stale = ListProjection([remove], vault: vault, library: updated)
        XCTAssertEqual(stale.visible(updated.notes, in: .all), updated.notes)
        let switched = ListProjection([remove], vault: "other", library: library)
        XCTAssertEqual(switched.visible(library.notes, in: .all), library.notes)
    }

    func testArchiveRemovesFromOpenListsAndFavoritesAndRestoreLeavesArchive() {
        let target = ListAdmission(vault: vault, notes: [first, second])
        let pending = showing([flag(first, "_favorite"), .bulk(target, .archive)])
        for scope in [CollectionScope.all, .inbox, .view("List"), .folder("Test"), .type("Note")] {
            XCTAssertTrue(pending.visible(library.notes, in: scope).isEmpty)
        }
        XCTAssertEqual(pending.count(in: .archive, library: library), 2)
        XCTAssertEqual(pending.count(in: .inbox, library: library), 0)
        XCTAssertTrue(pending.favorites(in: library).isEmpty)
        let old = first.revised(source: "---\n_archived: true\n---\n# One", modified: .now)
        let archived = Library(notes: [old])
        let restore = ListEdit.bulk(ListAdmission(vault: vault, notes: [old]), .restore)
        let restored = ListProjection([restore], vault: vault, library: archived)
        XCTAssertTrue(restored.visible([old], in: .archive).isEmpty)
        XCTAssertTrue(restored.visible([old], in: .folder("Test"), archived: true).isEmpty)
        XCTAssertEqual(restored.count(in: .all, library: archived), 1)
    }

    func testTypeAndFolderCountsFollowPendingArchiveAndDelete() {
        let one = Note(path: "Coast/A.md", source: first.source, modified: .now)
        let two = Note(path: "Coast/B.md", source: second.source, modified: .now)
        let items = Library(notes: [one, two])
        let remove = ListEdit.delete(ListAdmission(vault: vault, notes: [one]))
        let pending = ListProjection([remove, flag(two, "_archived")], vault: vault, library: items)
        for scope in [CollectionScope.type(two.type), .folder("Coast")] {
            XCTAssertEqual(items.scopeCounts(scope, pending: pending), ScopeCounts(open: 0, archived: 1))
            XCTAssertEqual(items.scopeCounts(scope), ScopeCounts(open: 2, archived: 0))
        }
    }

    func testMoveAndStaleFlagDoNotHideAReplacementAtTheSamePath() {
        let move = NoteMove(vault: vault, note: first, destination: "Renamed.md")
        let pending = showing([.move(move), flag(second, "_archived")])
        XCTAssertEqual(pending.visible(library.notes, in: .all), [first])
        let latest = second.revised(source: "# Changed", modified: .now)
        XCTAssertFalse(pending.state(of: latest).archived)
    }

    private func showing(_ edits: [ListEdit]) -> ListProjection {
        ListProjection(edits, vault: vault, library: library)
    }

    private func flag(_ note: Note, _ key: String, _ enabled: Bool = true) -> ListEdit {
        .flag(FlagEdit(vault: vault, note: note, key: key, enabled: enabled))
    }
}
