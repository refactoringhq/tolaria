import Foundation
import XCTest
@testable import TolariaCore

final class NeighborhoodScaleTests: XCTestCase {
    func testSixThousandDirectReferencesRemainInReverseModificationOrder() {
        let targets = (1...6000).map { index in
            Note(path: "notes/target-\(index).md", source: "# Target \(index)",
                 modified: Date(timeIntervalSince1970: TimeInterval(index)))
        }
        let links = targets.map { "'[[\($0.path)]]'" }.joined(separator: ", ")
        let source = Note(path: "hub.md", source: "---\nrelated_to: [\(links)]\n---\n# Hub",
                          modified: Date(timeIntervalSince1970: 0))
        let library = Library(notes: targets + [source])
        let result = library.neighborhood(for: source)
        XCTAssertEqual(result.groups.count, 1)
        XCTAssertEqual(result.notes.map(\.path), [source.path] + targets.reversed().map(\.path))
    }
}
