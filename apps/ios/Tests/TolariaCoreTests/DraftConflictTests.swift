import XCTest
@testable import TolariaCore

final class DraftConflictTests: XCTestCase {
    func testRecoverTheLatestDraftAsANewFileKeepingTheExternalVersion() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        var draft = DraftBuffer(path: "Plans/A.md", original: "# Before")
        try fixture.save(draft.path, "# External")
        draft.text = "# Local"
        let stale = try XCTUnwrap(draft.prepare())
        do {
            try await fixture.disk.save(stale)
            XCTFail("Stale save accepted")
        } catch WorkspaceFileError.externalChange {
            draft.finish(stale, success: false)
        }
        draft.text += "\r\nLatest"
        let result = try await fixture.disk.keepBoth(draft)
        XCTAssertEqual(try fixture.bytes("Plans/A.md"), Data("# External".utf8))
        XCTAssertEqual(try fixture.bytes(result.path), Data("# Local\r\nLatest".utf8))
        XCTAssertEqual(result.source, draft.text)
        let next = DraftWrite(path: result.path, content: "Editing again", expected: result.source)
        try await fixture.disk.save(next)
        XCTAssertEqual(try fixture.bytes(result.path), Data("Editing again".utf8))
    }

    func testRecoveryDoesNotOverwriteAnExistingCopy() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Current")
        var draft = DraftBuffer(path: "A.md", original: "Initial")
        draft.text = "One"
        let copy = try await fixture.disk.keepBoth(draft)
        draft.text = "Two"
        let another = try await fixture.disk.keepBoth(draft)
        XCTAssertNotEqual(copy.path, another.path)
        XCTAssertEqual(try fixture.bytes(copy.path), Data("One".utf8))
        XCTAssertEqual(try fixture.bytes(another.path), Data("Two".utf8))
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Current".utf8))
    }
}
