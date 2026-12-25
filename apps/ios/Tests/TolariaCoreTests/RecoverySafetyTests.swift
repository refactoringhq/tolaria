import XCTest
@testable import TolariaCore

final class RecoverySafetyTests: XCTestCase {
    func testFallbackDoesNotRestoreConsentOrGitAutomation() async throws {
        for suffix in [".pending", ".backup"] {
            let fixture = try VaultStorageFixture(self)
            let path = "Documents/.tolaria-mobile-config/settings.json"
            let old = #"{"autoGit":true,"analytics":true,"crashReporting":true,"theme":"dark","updateChannel":"alpha"}"#
            try fixture.write("bad", to: path)
            try fixture.write(old, to: path + suffix)
            let preferences = try await MobilePreferences(home: fixture.home).readSettings()
            XCTAssertFalse(preferences.analytics)
            XCTAssertFalse(preferences.crashReporting)
            XCTAssertFalse(preferences.autoGit)
            XCTAssertEqual(preferences.theme, .dark)
            XCTAssertEqual(preferences.updateChannel, .stable)
        }
    }

    func testPublishedWriteRetriesItsReceiptBeforeFlushingNextKeystroke() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("a.md", "# One")
        var draft = DraftBuffer(path: "a.md", original: "# One")
        draft.text = "# Two"
        let first = try XCTUnwrap(draft.prepare())
        var store = try managedWorkspaceText(fixture.root.absoluteString, home: fixture.home)
        store.afterStage = { if $0 == .published { throw CocoaError(.fileWriteOutOfSpace) } }
        XCTAssertThrowsError(try store.write("a.md", content: first.content, identifier: first.token.uuidString))
        draft.finish(first, success: false)
        draft.text = "# Three"
        let retry = try XCTUnwrap(draft.prepare())
        XCTAssertEqual(retry.token, first.token)
        XCTAssertEqual(retry.content, first.content)
        try await fixture.disk.save(retry)
        draft.finish(retry, success: true)
        let next = try XCTUnwrap(draft.prepare())
        XCTAssertEqual(next.expected, "# Two")
        try await fixture.disk.save(next)
        XCTAssertEqual(try fixture.bytes("a.md"), Data("# Three".utf8))
        await expectVaultError { try await fixture.disk.write("a.md", source: "# Three", expecting: nil) }
    }

    func testLegacyHiddenViewsDoNotPreventBulkEdits() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(".laputa/views/board.yml", "name: Board\n")
        try fixture.save("a.md", "# First\n")
        _ = try await fixture.run(.bulk(paths: ["a.md"], action: .archive))
        XCTAssertEqual(try fixture.bytes(".laputa/views/board.yml"), Data("name: Board\n".utf8))
        let updated = try XCTUnwrap(String(data: fixture.bytes("a.md"), encoding: .utf8))
        XCTAssertTrue(updated.contains("_archived: true"))
    }
}
