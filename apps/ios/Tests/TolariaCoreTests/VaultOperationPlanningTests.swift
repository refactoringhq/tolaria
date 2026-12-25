import XCTest
@testable import TolariaCore

final class VaultOperationPlanningTests: XCTestCase {
    func testRewritesEndAtUnambiguousTargetsAndPreserveByteRanges() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/A.md", "# Topic")
        try fixture.save("Notes/B.md", "# Other")
        try fixture.save("More/A.md", "# Third")
        let before = "\u{FEFF}---\r\nparent: \"[[Notes/A.md|Q]]\" # comment\r\n---\r\n" +
            "[[A]] [[Topic#Part|Alias]] [[lab/Notes/B]]\r\n\\[[Notes/A]]\r\n" +
            "\u{60}[[Notes/A]]\u{60}\r\n~~~\r\n[[Notes/A]]\r\n~~~\r\n"
        try fixture.save("Type/Tasks.md", before)
        let plan = try await plan(.move(from: "Notes", to: "New"), fixture)
        let revision = try XCTUnwrap(plan.edits.first)
        let after = before.replacingOccurrences(of: "Notes/A.md|", with: "New/A|")
            .replacingOccurrences(of: "Topic#", with: "New/A#")
            .replacingOccurrences(of: "lab/Notes/B", with: "lab/New/B")
        XCTAssertEqual(plan.edits.count, 1)
        XCTAssertEqual(revision.before, Data(before.utf8))
        XCTAssertEqual(revision.after, Data(after.utf8))
    }

    func testRebasesImagesAndExplicitMarkdownWithoutTouchingExternalURLs() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Notes/One.md", "[A](../A.md) [External](https://example.com/A.md)")
        try fixture.save("A.md", "# A\r\n![](Photo%20One.png)\r\n")
        try fixture.save("Photo One.png", Data([0, 0xFF]))
        let plan = try await plan(.move(from: "A.md", to: "Notes/New.md"), fixture)
        let byPath = Dictionary(uniqueKeysWithValues: plan.edits.map { ($0.path, $0.after) })
        XCTAssertEqual(byPath["Notes/New.md"], Data("# A\r\n![](../Photo%20One.png)\r\n".utf8))
        XCTAssertEqual(byPath["Notes/One.md"], Data("[A](New.md) [External](https://example.com/A.md)".utf8))
    }

    func testBulkChangesRetainVisibleOrderAndSkipRepeatedIDs() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        for path in ["A.md", "B.md", "C.md"] { try fixture.save(path, "# Note\r\n") }
        let plan = try await plan(.bulk(paths: ["C.md", "A.md", "C.md"], action: .organize), fixture)
        XCTAssertEqual(plan.edits.map(\.path), ["C.md", "A.md"])
        XCTAssertEqual(plan.edits.first?.after, Data("---\r\n_organized: true\r\n---\r\n# Note\r\n".utf8))
    }

    private func plan(_ action: VaultOperation, _ fixture: OperationFixture) async throws -> VaultOperationPlan {
        let snapshot = try await fixture.disk.snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: "Lab")
        return try VaultOperationPlan(action: action, catalog: catalog, record: fixture.home)
    }
}
