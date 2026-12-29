import XCTest
@testable import TolariaCore

final class SidebarCountIndexTests: XCTestCase {
    let vault = "Desk"
    let scopes: [CollectionScope] = [
        .inbox, .all, .archive, .folder("One"), .folder("One/A"), .folder("One/AB"),
        .folder("Other"), .folder("One/Attachments"), .folder("One/Café"), .folder("Empty")
    ]

    func testCountsMatchRowsAfterInsertsReplacementsAndRemoval() {
        let notes = [
            note("One/A/Red.md"), note("One/AB/Blue.md", "_organized: true"),
            note("One/Attachments/Green.md"), note("One/Cafe\u{301}/Rose.md", "_archived: true"),
            note("Other/Book.md", "type: Type"), note("Start.md")
        ]
        let original = Library(notes: notes)
        verify(original)
        var current = original
        for item in [note("One/Café/New.md"), note("One/A/Red.md", "_archived: true"),
                     note("One/AB/Blue.md"), note("Other/Book.md"), note("Start.md", "_organized: true")] {
            current = current.replacing(item)
            verify(current)
        }
        for item in notes {
            current = current.removing(item)
            verify(current)
        }
        verify(original)
    }

    func testQueueOverlayIsScopedAndStaleContentDoesNotAdjustCounts() {
        let task = note("One/A/Red.md", "type: Task")
        let archived = note("One/AB/Blue.md", "_archived: true")
        let deleted = note("One/Attachments/Green.md")
        let library = Library(notes: [task, archived, deleted, note("Other/Unrelated.md")])
        let edits: [ListEdit] = [
            .bulk(target(task), .archive), .bulk(target(archived), .restore), .delete(target(deleted))
        ]
        let pending = ListProjection(edits, vault: vault, library: library)
        XCTAssertEqual(pending.count(in: .folder("One"), library: library), 1)
        XCTAssertEqual(pending.count(in: .folder("One/AB"), library: library), 1)
        XCTAssertEqual(pending.count(in: .folder("One/A"), library: library), 0)
        XCTAssertEqual(pending.count(in: .type("Task"), library: library), 0)
        XCTAssertEqual(pending.count(in: .archive, library: library), 1)
        XCTAssertEqual(pending.count(in: .all, library: library), 2)
        let updated = library.replacing(note(task.path))
        XCTAssertEqual(pending.count(in: .folder("One"), library: updated), 2)
        XCTAssertEqual(pending.count(in: .archive, library: updated), 0)
        verify(library)
    }

    func testDuplicatePathsRemainConsistentAcrossRebuild() {
        let original = note("One/A/Red.md")
        let second = note(original.path, "_archived: true")
        let library = Library(notes: [original, original, second])
        verify(library)
        let pending = ListProjection([.delete(target(original))], vault: vault, library: library)
        XCTAssertEqual(pending.count(in: .folder("One"), library: library), 0)
        verify(library.replacing(second))
        verify(library.removing(original))
    }

    func testAllFolderBadgesIncludeTheirDescendants() {
        let notes = (0..<2_400).map { note("Shelf/\($0 % 120)/Books/\($0).md") }
        let library = Library(notes: notes)
        let edits = [ListEdit.bulk(target(notes[0]), .archive)]
        let folders = (0..<120).map { CollectionScope.folder("Shelf/\($0)") }
        for queue in [[], edits] {
            let pending = ListProjection(queue, vault: vault, library: library)
            let start = ContinuousClock.now
            let counts = folders.map { pending.count(in: $0, library: library) }
            let elapsed = start.duration(to: .now)
            XCTAssertEqual(counts[0], 20 - queue.count)
            XCTAssertEqual(counts.dropFirst(), ArraySlice(repeating: 20, count: 119))
            XCTAssertEqual(counts.reduce(0, +), pending.count(in: .folder("Shelf"), library: library))
            print("120 folder badges, 2400 notes, \(queue.count) pending edits:", elapsed)
        }
    }

    private func verify(_ library: Library) {
        let pending = ListProjection([], vault: vault, library: library)
        for scope in scopes {
            XCTAssertEqual(pending.count(in: scope, library: library), library.members(of: scope).count, "\(scope)")
        }
    }

    private func target(_ item: Note) -> ListAdmission {
        ListAdmission(vault: vault, notes: [item])
    }

    private func note(_ path: String, _ fields: String = "") -> Note {
        Note(path: path, source: "---\n\(fields)\n---\n# Test", modified: .distantPast)
    }
}
