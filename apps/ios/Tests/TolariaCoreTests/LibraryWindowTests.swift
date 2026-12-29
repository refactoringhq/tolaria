import XCTest
@testable import TolariaCore

final class LibraryWindowTests: XCTestCase {
    func testDayGroupingOnlyVisitsTheVisiblePrefixAndPreservesOrderAcrossExpansion() {
        var window = LibraryWindow()
        let boundary = window.limit
        let rows = (0..<(boundary + 2)).map { index in
            Note(path: "\(index).md", source: "# Note",
                 modified: index < boundary - 1 ? .distantFuture : .distantPast)
        }
        var visits = 0
        let days = window.visibleDays(rows) { note in
            visits += 1
            return note.modified
        }
        XCTAssertEqual(visits, boundary)
        XCTAssertEqual(days.map(\.date), [.distantFuture, .distantPast])
        XCTAssertEqual(days.flatMap(\.notes).map(\.path), rows.prefix(boundary).map(\.path))
        window.reveal(after: boundary)
        let expanded = window.visibleDays(rows, by: \.modified)
        XCTAssertEqual(expanded.map(\.notes.count), [boundary - 1, 3])
        XCTAssertEqual(expanded.flatMap(\.notes).map(\.path), rows.map(\.path))
    }

    func testInitialFootprintIsBoundedButAllSixThousandRowsAreReachableInOrder() {
        let paths = (1...6_000).map(String.init)
        var window = LibraryWindow()
        XCTAssertLessThan(window.limit, 120)
        var seen = [String]()
        var offset = 0
        while offset < paths.count {
            let slice = paths.prefix(window.limit).dropFirst(offset)
            XCTAssertFalse(slice.isEmpty)
            guard !slice.isEmpty else { return }
            seen.append(contentsOf: slice)
            offset += slice.count
            window.reveal(after: offset)
        }
        XCTAssertEqual(seen, paths)
    }

    func testSectionCutoffDoesNotDropCountOrAddEmptySections() {
        var window = LibraryWindow()
        let capacity = window.limit
        let first = NoteDay(date: .distantFuture, notes: [note(0)])
        let second = NoteDay(date: .distantPast, notes: (1...capacity).map(note))
        let all = [first, second, first]
        let visible = window.visible(all)
        XCTAssertEqual(visible.count, 2)
        XCTAssertEqual(visible.last?.notes.count, capacity - 1)
        XCTAssertEqual(visible.last?.count, capacity)
        window.reveal(after: capacity)
        XCTAssertEqual(window.visible(all).count, 3)
        let updated = window.limit
        window.reveal(after: capacity)
        XCTAssertEqual(window.limit, updated)
    }

    private func note(_ index: Int) -> Note {
        Note(path: "\(index).md", source: "# \(index)", modified: .distantPast)
    }
}
