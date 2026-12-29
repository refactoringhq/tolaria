import XCTest
@testable import TolariaCore

final class SavedViewTests: XCTestCase {
    let source = """
    name: Projects
    sort: property:onboarding:asc
    filters:
      all:
      - field: type
        op: equals
        value: Project
      - any:
        - field: status
          op: is_empty
        - field: related_to
          op: contains
          value: Tolaria
    """

    func testNestedSavedViewUsesPropertySort() throws {
        let view = try SavedView(path: "views/my-view.yml", source: source)
        let data = [
            note("A", "type: Project\nonboarding: 10"),
            note("B", "type: Project\nonboarding: 2\nstatus: Active\nrelated_to: \"[[tolaria]]\""),
            note("C", "type: Note"), note("D", "type: Project\nstatus: Closed")
        ]
        let library = Library(notes: data)
        XCTAssertEqual(view.rows(in: library).map(\.path), ["B.md", "A.md"])
        XCTAssertEqual(view.count(in: library), 2)
        XCTAssertEqual(Set(view.matching(in: library).map(\.path)), ["A.md", "B.md"])
    }

    private func note(_ name: String, _ yaml: String) -> Note {
        Note(path: name + ".md", source: "---\n\(yaml)\n---\n# \(name)", modified: Date())
    }
}
