import XCTest
@testable import TolariaCore

@MainActor
final class TrashSelectionTests: XCTestCase {
    func testSearchUsesTitleExcerptAndPathWithoutSearchingPrivateMetadata() async throws {
        let first = try item("Other.md")
        let samePath = try item("Other.md")
        let unreadable = try item("Missing.md")
        let items = [first, samePath, unreadable]
        let index = try await TrashSearchIndex.read(items) { entry in
            if entry == unreadable { throw CocoaError(.fileReadUnknown) }
            let source = entry == first ? "---\nsecret: hidden\n---\n# Café\nPay attention\n\nPrivate body" : "# Trip"
            return Note(path: entry.path, source: source, modified: .distantPast)
        }
        XCTAssertTrue(index.partial)
        XCTAssertEqual(index.matching(" CAFE ", in: items), [first])
        XCTAssertEqual(index.matching("attention", in: items), [first])
        XCTAssertEqual(index.matching("trip", in: items), [samePath])
        XCTAssertEqual(index.matching("other", in: items), [first, samePath])
        XCTAssertEqual(index.matching("missing", in: items), [unreadable])
        XCTAssertEqual(index.matching("hidden", in: items), [])
        XCTAssertEqual(index.matching("private", in: items), [])
        XCTAssertEqual(index.matching("", in: items), items)
    }

    func testOrderedRestoreStopsBeforeChangedDestinationAndRetainsPendingMembers() async throws {
        let items = try ["First.md", "Taken.md", "Other.md"].map(item)
        let selection = TrashSelection(items)
        selection.toggleAll()
        var writes = [String]()
        var checked = [String]()
        await selection.restore(prepare: {}, destination: { entry in
            checked.append(entry.path)
            return entry == items[1] ? "Taken-recovered.md" : entry.path
        }, write: { entry in
            writes.append(entry.path)
            return self.change(entry)
        }, refresh: { _ in })
        XCTAssertEqual(checked, ["First.md", "Taken.md"])
        XCTAssertEqual(writes, ["First.md"])
        XCTAssertEqual(selection.restored, [items[0].id])
        XCTAssertEqual(selection.stopped, items[1])
        XCTAssertEqual(selection.chosen, [items[1].id, items[2].id])
        XCTAssertEqual(selection.remaining, Array(items.dropFirst()))
        XCTAssertEqual(selection.total, 3)
        selection.toggle(items[1])
        await selection.restore(prepare: {}, destination: { $0.path }, write: { entry in
            writes.append(entry.path)
            return self.change(entry)
        }, refresh: { _ in })
        XCTAssertEqual(writes, ["First.md", "Other.md"])
        XCTAssertEqual(selection.remaining, [items[1]])
        XCTAssertTrue(selection.chosen.isEmpty)
        XCTAssertNil(selection.stopped)
    }

    func testSameNameDeletionsStayDistinctAndAreRecheckedAfterEachWrite() async throws {
        let first = try item("Plan.md")
        let other = try item("Plan.md")
        let selection = TrashSelection([first, other])
        selection.toggleAll()
        var saved = [TrashItem]()
        await selection.restore(prepare: {}, destination: { saved.isEmpty ? $0.path : nil }, write: { entry in
            saved.append(entry)
            return self.change(entry)
        }, refresh: { _ in })
        XCTAssertEqual(saved, [first])
        XCTAssertEqual(selection.stopped, other)
        XCTAssertEqual(selection.chosen, [other.id])
        selection.toggleAll()
        XCTAssertTrue(selection.chosen.isEmpty)
        selection.toggleAll()
        XCTAssertEqual(selection.chosen, [other.id])
    }

    func testFailedRefreshPreservesConfirmedWriteButResumedActionNeverCounts() async throws {
        let items = try ["First.md", "Other.md"].map(item)
        let selection = TrashSelection(items)
        selection.toggleAll()
        await selection.restore(prepare: {}, destination: { $0.path }, write: { self.change($0) },
                                refresh: { _ in throw CocoaError(.fileReadUnknown) })
        XCTAssertEqual(selection.stopped, items[0])
        XCTAssertEqual(selection.chosen, [items[1].id])
        var refreshed = false
        await selection.restore(prepare: {}, destination: { $0.path }, write: { entry in
            var change = self.change(entry)
            change.resumedAction = true
            return change
        }, refresh: { _ in refreshed = true })
        XCTAssertTrue(refreshed)
        XCTAssertEqual(selection.restored, [items[0].id])
        XCTAssertEqual(selection.chosen, [items[1].id])
        XCTAssertEqual(selection.stopped, items[1])
    }

    func testRejectsMissingFolderAndEvenCanonicallyEquivalentRenames() async throws {
        let entry = try item("Folder/Café.md")
        let selection = TrashSelection([entry])
        selection.toggleAll()
        for destination in [nil, "Folder/Cafe\u{301}.md"] {
            await selection.restore(prepare: {}, destination: { _ in destination }, write: { item in
                XCTFail("Unapproved destination")
                return self.change(item)
            }, refresh: { _ in XCTFail("Unexpected update") })
            XCTAssertEqual(selection.chosen, [entry.id])
            XCTAssertEqual(selection.stopped, entry)
        }
    }

    private func item(_ path: String) throws -> TrashItem {
        let root = try WorkspaceDirectoryIdentity(FileManager.default.temporaryDirectory)
        return TrashItem(vault: root, record: UUID(), archive: UUID(), path: path, digest: "fixture")
    }

    private func change(_ item: TrashItem) -> VaultChange {
        VaultChange(moved: [:], deleted: [], changedPaths: [item.path], canUndo: true, canRedo: false)
    }
}
