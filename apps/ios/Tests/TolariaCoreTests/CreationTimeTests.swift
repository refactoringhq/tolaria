import XCTest
@testable import TolariaCore

final class CreationTimeTests: XCTestCase {
    func testBuiltInSortUsesFileTimesAndPropertySortUsesFrontmatter() {
        let first = Note(path: "a.md", source: "---\ncreated: 2020-01-01\n---\n# A", modified: date(3), created: nil)
        let second = Note(path: "b.md", source: "---\ncreated: 2020-01-03\n---\n# B",
                          modified: date(1), created: date(2))
        let last = Note(path: "c.md", source: "---\ncreated: 2020-01-02\n---\n# C", modified: date(5), created: date(1))
        let notes = [last, first, second]
        XCTAssertEqual(ViewSort("created:desc").ordered(notes).map(\.title), ["A", "B", "C"])
        XCTAssertEqual(ViewSort("property:created:desc").ordered(notes).map(\.title), ["B", "C", "A"])
        XCTAssertEqual(second.revised(source: "# Two", modified: date(9)).created, date(2))
        XCTAssertNil(first.revised(source: "# One", modified: date(9)).created)
    }

    func testIndexReportsTheOriginalCreationTimeAfterSave() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("time.md", "# Now")
        let path = fixture.root.appending(path: "time.md").path
        let origin = date(1_650_000_000)
        try FileManager.default.setAttributes([.creationDate: origin], ofItemAtPath: path)
        let initial = try await fixture.disk.snapshot()
        XCTAssertEqual(initial.files.first?.created, origin)
        try await fixture.disk.write("time.md", source: "# Updated", expecting: "# Now")
        let changed = try await fixture.disk.snapshot()
        XCTAssertEqual(changed.files.first?.created, origin)
        try await fixture.run(.revise(path: "time.md", before: "# Updated", after: "# Final"))
        let revised = try await fixture.disk.snapshot()
        XCTAssertEqual(revised.files.first?.created, origin)
        try await fixture.operations.undo()
        let undone = try await fixture.disk.snapshot()
        XCTAssertEqual(undone.files.first?.created, origin)
    }

    private func date(_ seconds: TimeInterval) -> Date { Date(timeIntervalSince1970: seconds) }
}
