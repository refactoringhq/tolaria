import XCTest
@testable import TolariaCore

final class ListAdmissionTests: XCTestCase {
    private let first = Note(path: "One.md", source: "# One", modified: .distantPast)
    private let second = Note(path: "Two.md", source: "# Two", modified: .distantPast)

    func testIndependentRowsRemainEligibleDuringOtherEdits() throws {
        let firstChange = ListAdmission(vault: "desk", notes: [first])
        let secondChange = ListAdmission(vault: "desk", notes: [second])
        let documents = Library(notes: [first, second])
        let updated = documents.replacing(first.revised(source: "# One again", modified: Date()))
        XCTAssertFalse(firstChange.current(in: "desk", library: updated))
        XCTAssertTrue(secondChange.current(in: "desk", library: updated))
        XCTAssertFalse(secondChange.current(in: "elsewhere", library: documents))
        XCTAssertFalse(secondChange.current(in: "desk", library: documents.removing(second)))
    }

    func testQueuedBulkActionChecksEveryOriginalByteWithoutUnicodeFolding() {
        let original = second.revised(source: "café", modified: .distantPast)
        let replacement = second.revised(source: "cafe\u{301}", modified: .distantPast)
        let request = ListAdmission(vault: "desk", notes: [first, original])
        let updated = Library(notes: [first, replacement])
        XCTAssertFalse(request.current(in: "desk", library: updated))
    }
}
