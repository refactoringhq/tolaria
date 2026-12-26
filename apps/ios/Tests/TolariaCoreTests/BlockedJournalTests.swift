import XCTest
@testable import TolariaCore

final class BlockedJournalTests: XCTestCase {
    func testConflictCopySurvivesAStalePublishedJournalAndPreservesTheNewerDraft() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        var draft = try pending(fixture)
        try fixture.save("A.md", "External")
        draft.text = "Latest 🦋"
        let copy = try await fixture.disk.keepBoth(draft)
        XCTAssertEqual(try fixture.bytes(copy.path), Data(draft.text.utf8))
        XCTAssertEqual(try fixture.bytes("A.md"), Data("External".utf8))
        let reopened = try await fixture.disk.snapshot()
        XCTAssertEqual(reopened.files.count, 2)
    }

    func testASeparateAttemptCannotRetireSomeoneElsesJournal() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        _ = try pending(fixture)
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        let journal = try Data(contentsOf: store.journal)
        try fixture.save("A.md", "External")
        var other = DraftBuffer(path: "A.md", original: "Initial")
        other.text = "Different session"
        await expectVaultError { _ = try await fixture.disk.keepBoth(other) }
        XCTAssertEqual(try Data(contentsOf: store.journal), journal)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("External".utf8))
    }

    func testMultiFileJournalsStayIntact() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let draft = try pending(fixture, additional: [.init(path: "B.md", content: "B")])
        try fixture.save("A.md", "External")
        let store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        let journal = try Data(contentsOf: store.journal)
        await expectVaultError { _ = try await fixture.disk.keepBoth(draft) }
        XCTAssertEqual(try Data(contentsOf: store.journal), journal)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("External".utf8))
        XCTAssertFalse(fixture.exists("B.md"))
    }

    private func pending(_ fixture: OperationFixture, additional: [WorkspaceTextChange] = []) throws -> DraftBuffer {
        try fixture.save("A.md", "Initial")
        var draft = DraftBuffer(path: "A.md", original: "Initial")
        draft.text = "Earlier draft"
        let write = try XCTUnwrap(draft.prepare())
        var store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        store.afterStage = { if $0 == .published { throw CocoaError(.fileWriteOutOfSpace) } }
        let entries = [WorkspaceTextChange(path: write.path, content: write.content)] + additional
        XCTAssertThrowsError(try store.writeBatch(entries, identifier: write.token.uuidString))
        draft.finish(write, success: false)
        return draft
    }
}
