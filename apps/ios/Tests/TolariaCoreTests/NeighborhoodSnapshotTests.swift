import XCTest
@testable import TolariaCore

final class NeighborhoodSnapshotTests: XCTestCase {
    let source = Note(path: "notes/source.md", source: "# Main", modified: .distantPast)
    let link = Note(path: "ref.md", source: "# Second\n[[desk/notes/source]]", modified: .distantPast)
    let revision = UUID()

    func testListAndInspectorStayWithTheirOriginalNoteAndAlias() throws {
        let library = Library(notes: [source, link])
        let target = NeighborhoodRequest(path: source.path, alias: "desk", revision: revision)
        let result = try target.resolve(in: library)
        XCTAssertEqual(result.matching(target)?.notes, [source, link])
        XCTAssertEqual(result.matching(target)?.references.flatMap(\.notes), [link])
        let otherNote = NeighborhoodRequest(path: link.path, alias: "desk", revision: revision)
        let renamed = NeighborhoodRequest(path: source.path, alias: "office", revision: revision)
        let updated = NeighborhoodRequest(path: source.path, alias: "desk", revision: UUID())
        XCTAssertNil(result.matching(otherNote))
        XCTAssertNil(result.matching(renamed))
        XCTAssertNil(result.matching(updated))
        XCTAssertEqual(try renamed.resolve(in: library).matching(renamed)?.notes, [source])
    }

    func testRemovedSourceDoesNotReturnStaleResults() throws {
        let target = NeighborhoodRequest(path: source.path, alias: nil, revision: revision)
        let result = try target.resolve(in: Library(notes: [link]))
        XCTAssertNil(result.matching(target))
    }
}
