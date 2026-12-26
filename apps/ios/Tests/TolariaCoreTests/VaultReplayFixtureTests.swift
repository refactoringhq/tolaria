import XCTest
@testable import TolariaCore

/// A version-one journal captured between the last durable step and the
/// final stack update. Reopening it must expose only that one change.
final class VaultReplayFixtureTests: XCTestCase {
    func testRetryAfterFinalUndoStepPreservesEarlierAction() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try seed(fixture, direction: "undo")
        let result = try await fixture.operations.undo()
        XCTAssertTrue(result.canUndo)
        XCTAssertTrue(result.canRedo)
        XCTAssertEqual(result.changedPaths, ["Latest.md"])
        XCTAssertEqual(try fixture.bytes("Prior.md"), Data("Prior".utf8))
    }

    func testRetryAfterFinalRedoStepPreservesLaterAction() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try seed(fixture, direction: "redo")
        let result = try await fixture.operations.redo()
        XCTAssertTrue(result.canRedo)
        XCTAssertTrue(result.canUndo)
        XCTAssertEqual(result.changedPaths, ["Latest.md"])
        XCTAssertEqual(try fixture.bytes("Prior.md"), Data("Prior".utf8))
    }

    func testRetryAfterFinalSubmitStepDoesNotRequireTheStaleSnapshot() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try seed(fixture, direction: "submit")
        let edit = VaultOperation.revise(path: "Latest.md", before: "Before", after: "After")
        let stale = VaultSnapshot(files: [], folders: [])
        let result = try await fixture.operations.perform(edit, expecting: stale)
        XCTAssertTrue(result.canUndo)
        XCTAssertEqual(result.changedPaths, ["Latest.md"])
        XCTAssertEqual(try fixture.bytes("Latest.md"), Data("After".utf8))
    }

    private func seed(_ fixture: OperationFixture, direction: String) throws {
        let relative = try managedWorkspaceRelativePath(fixture.root.absoluteString, home: fixture.home)
        let key = textRecoveryDigest(Data(relative.utf8))
        let directory = fixture.home.appending(path: "Library/Application Support/TolariaOperations/\(key)")
        try fixture.save("Prior.md", "Prior")
        try fixture.save("Latest.md", direction == "undo" ? "Before" : "After")
        let prior = try record(in: directory, path: "Prior.md", before: "Old", after: "New")
        let latest = try record(in: directory, path: "Latest.md", before: "Before", after: "After")
        let pending: [String: Any] = [
            "record": latest, "identifier": UUID().uuidString, "direction": [direction: [String: String]()], "step": 1
        ]
        let state: [String: Any] = [
            "version": 1, "pending": pending,
            "undo": direction == "undo" ? [prior, latest] : [],
            "redo": direction == "redo" ? [prior, latest] : []
        ]
        try JSONSerialization.data(withJSONObject: state).write(to: directory.appending(path: "history.json"))
    }

    private func record(in directory: URL, path: String, before: String, after: String) throws -> String {
        let identifier = UUID().uuidString
        let folder = directory.appending(path: identifier)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let note = Note(path: path, source: before, modified: .distantPast)
        var plan = VaultOperationPlan()
        plan.edits = [VaultRevision(note: note, content: after, path: path)]
        try JSONEncoder().encode(plan).write(to: folder.appending(path: "plan.json"))
        return identifier
    }
}
