import XCTest
@testable import TolariaCore

final class PulseVersionHistoryTests: XCTestCase {
    private let path = "Notes/Plan.md"
    private let original = "# Plan\nOriginal\n"
    private let earlier = "# Plan\nEarlier\n"
    private let draft = "---\r\nstatus: local\r\n---\r\n# Cafe\u{301}\r\n🌱\r\n"
    private let committed = "# Plan\nCommitted\n"

    func testPulseKeepsEachLocalRevisionAcrossReopenUndoAndRedo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let request = try await sample(vault)
        _ = try await vault.operations.restorePulse(request)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        try await check(reopened, current: committed, prior: [draft, earlier, original])
        try await reopened.undo()
        try await check(reopened, current: draft, prior: [earlier, original])
        try await reopened.redo()
        try await check(reopened, current: committed, prior: [draft, earlier, original])
    }

    func testReplayedPulseKeepsHistoryOnlyForTheRestoredFile() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let request = try await sample(vault)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        let change = try await interrupted.restorePulse(request)
        XCTAssertEqual(change.completedSubmission, request.replacement.id)
        try await check(vault.operations, current: committed, prior: [draft, earlier, original])
        try Data(committed.utf8).write(to: vault.root.appending(path: path), options: .atomic)
        let replaced = try await vault.operations.localVersions(for: note(committed))
        XCTAssertTrue(replaced.partial)
        XCTAssertTrue(replaced.versions.isEmpty)
    }

    private func sample(_ vault: OperationFixture) async throws -> PulseReplacement {
        try vault.save(path, original)
        try await vault.disk.save(DraftWrite(path: path, content: earlier, expected: original))
        try await vault.disk.save(DraftWrite(path: path, content: draft, expected: earlier))
        try await check(vault.operations, current: draft, prior: [earlier, original])
        return try PulseReplacement(current: note(draft), path: path, source: committed, root: vault.root)
    }

    private func check(_ operations: VaultOperations, current: String, prior: [String]) async throws {
        let history = try await operations.localVersions(for: note(current))
        XCTAssertFalse(history.partial)
        XCTAssertEqual(history.versions.map { Data($0.source.utf8) }, prior.map { Data($0.utf8) })
    }

    private func note(_ text: String) -> Note {
        Note(path: path, source: text, modified: .distantPast)
    }
}
