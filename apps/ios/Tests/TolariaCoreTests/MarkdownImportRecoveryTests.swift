import XCTest
@testable import TolariaCore

final class MarkdownImportRecoveryTests: XCTestCase {
    func testImportCopiesExactBytesAndUndoesAsOneOperation() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let text = "\u{FEFF}---\r\nprivate: keep\r\n---\r\n# A\r\n"
        let first = try fixture.external("A.md", text)
        let second = try fixture.external("B.markdown", "Another")
        let review = try await fixture.review([first, second])
        let change = try await fixture.submit(review)
        XCTAssertEqual(change.completedSubmission, review.id)
        XCTAssertNotNil(VaultFeedback(markdownImport: change))
        XCTAssertEqual(try fixture.files.bytes("A.md"), Data(text.utf8))
        XCTAssertTrue(review.matches(note: Note(path: "A.md", source: text, modified: .now)))
        let undone = try await fixture.files.operations.undo()
        XCTAssertFalse(undone.canUndo)
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertFalse(fixture.files.exists("B.markdown"))
        XCTAssertEqual(try Data(contentsOf: first), Data(text.utf8))
        try await fixture.files.operations.redo()
        XCTAssertEqual(try fixture.files.bytes("A.md"), Data(text.utf8))
        XCTAssertEqual(try fixture.files.bytes("B.markdown"), try Data(contentsOf: second))
    }

    func testReplacedDirectoryAndIdenticalFileAreNotAuthorized() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let source = try fixture.external("A.md", "Body")
        try fixture.files.save("Notes/One.md", "Existing")
        let folder = fixture.files.root.appending(path: "Notes")
        let review = try await fixture.review([source], folder: "Notes")
        try FileManager.default.moveItem(at: folder, to: fixture.files.home.appending(path: "Previous"))
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
        do {
            _ = try await fixture.submit(review)
            XCTFail("Accepted a different directory")
        } catch MarkdownImport.Failure.stale {}
        let next = try await fixture.review([source])
        _ = try await fixture.submit(next)
        let file = fixture.files.root.appending(path: "A.md")
        try FileManager.default.moveItem(at: file, to: fixture.files.home.appending(path: "Moved"))
        try fixture.files.save("A.md", "Body")
        do {
            try await fixture.files.operations.undo()
            XCTFail("Removed a different file")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try fixture.files.bytes("A.md"), Data("Body".utf8))
    }

    func testInterruptionResumesTheExactSelectionAndCannotSubmitTwice() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let review = try await interrupted(fixture)
        let change = try await fixture.files.operations.recover()
        XCTAssertEqual(change.completedSubmission, review.id)
        XCTAssertEqual(change.changedPaths, ["A.md", "B.md"])
        let again = try await review.refreshed(in: fixture.vault)
        do {
            _ = try await fixture.submit(again)
            XCTFail("Imported the same review twice")
        } catch {}
        XCTAssertFalse(fixture.files.exists("A (2).md"))
        try await fixture.files.operations.undo()
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertFalse(fixture.files.exists("B.md"))
    }

    func testLateCollisionReturnsEarlierCopiesWithoutOverwritingExternalData() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        _ = try await interrupted(fixture)
        try fixture.files.save("B.md", "External")
        let change = try await fixture.files.operations.recover()
        XCTAssertNil(change.completedSubmission)
        XCTAssertFalse(fixture.files.exists("A.md"))
        XCTAssertEqual(try fixture.files.bytes("B.md"), Data("External".utf8))
        XCTAssertFalse(change.canUndo)
        try await fixture.files.run(.createFolder(path: "Next"))
        XCTAssertTrue(fixture.files.exists("Next"))
    }

    func testGitImportRequiresUploadApprovalForEverySelectedFile() async throws {
        let fixture = try ImportFixture()
        defer { try? fixture.files.close() }
        let remote = try XCTUnwrap(URL(string: "https://github.com/example/example.git"))
        let git = Vault(id: "example", label: "Example", alias: nil, root: fixture.files.root, repositoryURL: remote)
        let file = try fixture.external("Private.md", "Private")
        let review = try await MarkdownImport.review(urls: [file], in: git)
        _ = try await fixture.submit(review)
        let paths = try VaultUploadProtection(root: git.root, home: fixture.files.home).paths()
        XCTAssertTrue(paths.contains("Private.md"))
    }

    private func interrupted(_ fixture: ImportFixture) async throws -> MarkdownImport {
        let one = try fixture.external("A.md", "First")
        let two = try fixture.external("B.md", "Second")
        let review = try await fixture.review([one, two])
        let writer = VaultOperations(root: fixture.files.root, home: fixture.files.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            _ = try await writer.importMarkdown(review, selected: [0, 1])
            XCTFail("Expected publication interruption")
        } catch let pending as InterruptedSubmission {
            XCTAssertEqual(pending.record, review.id)
        }
        XCTAssertTrue(fixture.files.exists("A.md"))
        XCTAssertFalse(fixture.files.exists("B.md"))
        return review
    }
}
