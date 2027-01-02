import XCTest
@testable import TolariaCore

final class MarkdownImportBoundaryTests: XCTestCase {
    func testReplacedFirstFilePreservedWhenResumingPartialImport() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let submitted = try await interrupt(fixture, step: 0)
        let path = fixture.files.root.appending(path: "A.md")
        try Data("Outside".utf8).write(to: path, options: .atomic)
        let change = try await fixture.files.operations.recover()
        XCTAssertNil(change.completedSubmission)
        XCTAssertEqual(change.rolledBackSubmission, submitted)
        XCTAssertFalse(change.canUndo)
        XCTAssertEqual(try fixture.files.bytes("A.md"), Data("Outside".utf8))
        XCTAssertFalse(fixture.files.exists("B.md"))
        try await assertAvailable(fixture)
    }

    func testExternalDeletionOfFirstFileAfterSecondRenameRollsBackOnlySurvivingCopy() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        _ = try await interrupt(fixture, step: 1)
        try FileManager.default.removeItem(at: fixture.files.root.appending(path: "A.md"))
        let change = try await fixture.files.operations.recover()
        XCTAssertNil(change.completedSubmission)
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertFalse(fixture.files.exists("B.md"))
        try await assertAvailable(fixture)
    }

    func testAlternateExtensionCollisionAfterInterruptionKeepsExternalNote() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        _ = try await interrupt(fixture, step: 0)
        try fixture.files.save("b.markdown", "Outside")
        let change = try await fixture.files.operations.recover()
        XCTAssertNil(change.completedSubmission)
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertFalse(fixture.files.exists("B.md"))
        XCTAssertEqual(try fixture.files.bytes("b.markdown"), Data("Outside".utf8))
        try await assertAvailable(fixture)
    }

    func testAlternateExtensionOnRedoLeavesReviewAvailableAfterConflictClears() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let one = try fixture.external("A.md", "First")
        _ = try await fixture.submit(fixture.review([one]))
        try await fixture.files.operations.undo()
        try fixture.files.save("A.markdown", "Outside")
        do {
            try await fixture.files.operations.redo()
            XCTFail("Shadowed an existing note")
        } catch { }
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertEqual(try fixture.files.bytes("A.markdown"), Data("Outside".utf8))
        try FileManager.default.removeItem(at: fixture.files.root.appending(path: "A.markdown"))
        try await fixture.files.operations.redo()
        XCTAssertEqual(try fixture.files.bytes("A.md"), Data("First".utf8))
    }

    private func assertAvailable(_ fixture: ImportFixture) async throws {
        let again = try await fixture.files.operations.recover()
        XCTAssertFalse(again.resumedAction)
        try await fixture.files.run(.createFolder(path: "Recovered"))
        XCTAssertTrue(fixture.files.exists("Recovered"))
    }

    private func interrupt(_ fixture: ImportFixture, step: Int) async throws -> UUID {
        let one = try fixture.external("A.md", "First")
        let two = try fixture.external("B.md", "Second")
        let review = try await fixture.review([one, two])
        let writer = VaultOperations(root: fixture.files.root, home: fixture.files.home) { current in
            if current == step { throw CocoaError(.fileWriteUnknown) }
        }
        do {
            _ = try await writer.importMarkdown(review, selected: [0, 1])
            XCTFail("Expected publication interruption")
        } catch let pending as InterruptedSubmission {
            XCTAssertEqual(pending.record, review.id)
        }
        return review.id
    }
}
