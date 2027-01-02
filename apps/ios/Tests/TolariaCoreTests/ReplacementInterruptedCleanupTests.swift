import XCTest
@testable import TolariaCore

final class ReplacementInterruptedCleanupTests: XCTestCase {
    func testDirectoryAtDestinationCannotTrapReopeningInRollback() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            _ = try await interrupted.replace(review, selected: ["A.md"])
            XCTFail("Did not stop after exchange")
        } catch is InterruptedSubmission {}
        try FileManager.default.moveItem(at: vault.root.appending(path: "A.md"),
                                         to: vault.root.appending(path: "Moved.md"))
        try vault.save("A.md/Child.md", "Separate")
        _ = try await vault.operations.recover()
        let current = try await vault.operations.recoveredReplacements()
        let text = try await vault.operations.readReplacement(XCTUnwrap(current.first))
        XCTAssertEqual(text, "Old")
        XCTAssertEqual(try vault.bytes("Moved.md"), Data("New".utf8))
        XCTAssertEqual(try vault.bytes("A.md/Child.md"), Data("Separate".utf8))
    }

    func testRetirementRecoversWhenOnlyTheHistoryUpdateWasPublished() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        _ = try await vault.operations.replace(review, selected: ["A.md"])
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let index = directory.appending(path: "history.json")
        let record = directory.appending(path: review.id.uuidString)
        // The committed index no longer references this record, but the
        // process stopped before the first cleanup operation.
        try JSONEncoder().encode(VaultHistoryState()).write(to: index, options: .atomic)
        let visible = try await vault.operations.recoveredReplacements()
        XCTAssertTrue(visible.isEmpty)
        try ReplacementExpiry.sweep(root: vault.root, directory: directory) { ProcessInfo.processInfo.systemUptime }
        let retired = try XCTUnwrap(ReplacementRecovery(record: record)?.slots.retirement)
        try ReplacementExpiry.sweep(root: vault.root, directory: directory) { retired.uptime / 2 }
        XCTAssertFalse(FileManager.default.fileExists(atPath: record.path))
        XCTAssertEqual(try vault.bytes("A.md"), Data("New".utf8))
    }

    private func prepare(_ vault: OperationFixture) throws -> VaultReplacement {
        try vault.save("A.md", "Old")
        let note = Note(path: "A.md", source: "Old", modified: .distantPast)
        return try VaultReplacementQuery(find: "Old", replacement: "New").review([note], root: vault.root)
    }
}
