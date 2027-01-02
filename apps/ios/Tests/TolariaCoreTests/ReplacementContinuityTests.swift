import XCTest
@testable import TolariaCore

final class ReplacementContinuityTests: XCTestCase {
    func testInterveningBulkUndoCannotEvictEvidenceForEarlierReplacement() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await archiveAfterReplacement(vault)
        for cycle in 0...1 {
            let reopened = VaultOperations(root: vault.root, home: vault.home)
            try await reopened.undo()
            XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
            try await reopened.undo()
            XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
            let restored = VaultOperations(root: vault.root, home: vault.home)
            try await restored.undo()
            XCTAssertEqual(try vault.bytes("A.md"), Data("Before".utf8))
            if cycle == 0 {
                for _ in 1...3 { try await restored.redo() }
            }
        }
    }

    func testIdenticalOutsideReplacementIsNeverAuthorizedByEvictedEvidence() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await archiveAfterReplacement(vault)
        try await vault.operations.undo()
        try await vault.operations.undo()
        let url = vault.root.appending(path: "A.md")
        let bytes = try vault.bytes("A.md")
        let original = try XCTUnwrap(LocalVersionIdentity(url))
        try bytes.write(to: url, options: .atomic)
        let outside = try XCTUnwrap(LocalVersionIdentity(url))
        XCTAssertNotEqual(original.number, outside.number)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        do {
            try await reopened.undo()
            XCTFail("An unrelated file replaced the witnessed output")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(LocalVersionIdentity(url), outside)
        XCTAssertEqual(try vault.bytes("A.md"), bytes)
    }

    func testOlderHistoryCarriesItsAlreadyObservedReplacementAcrossTheNextBulkUndo() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await archiveAfterReplacement(vault)
        try await vault.operations.undo()
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let file = directory.appending(path: "history.json")
        var state = try VaultHistoryState.read(from: file)
        let record = try XCTUnwrap(state.undo.first)
        state.replacementProofs = nil
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        try await reopened.undo()
        try await reopened.undo()
        XCTAssertEqual(try vault.bytes("A.md"), Data("Before".utf8))
        try await vault.run(.createFolder(path: "Branch"))
        let branched = try VaultHistoryState.read(from: file)
        let request = VaultPendingAction(record: record, direction: .redo)
        XCTAssertNotNil(branched.replacementProofs)
        XCTAssertNil(branched.replacementProofs?.evidence(for: request, root: vault.root))
    }

    func testStoredWitnessCannotOverrideAConflictingCurrentObservation() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await archiveAfterReplacement(vault)
        try await vault.operations.undo()
        try await vault.operations.undo()
        let root = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let file = root.appending(path: "history.json")
        var state = try VaultHistoryState.read(from: file)
        let record = try XCTUnwrap(state.undo.first)
        let archive = try XCTUnwrap(ReplacementRecovery(record: root.appending(path: record.uuidString)))
        let anchor = try XCTUnwrap(archive.entries.first?.revised)
        let other = try XCTUnwrap(LocalVersionIdentity(vault.root.appending(path: "B.md")))
        // Simulate conflicting optional evidence, leaving both files untouched.
        let conflict = LocalVersionProof(record: UUID(), before: anchor, after: other)
        state.continuity?.record(conflict, path: "A.md", target: anchor)
        try JSONEncoder().encode(state).write(to: file, options: .atomic)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        do {
            try await reopened.undo()
            XCTFail("Stored identity took precedence over conflicting continuity")
        } catch WorkspaceFileError.externalChange {}
        XCTAssertEqual(try vault.bytes("A.md"), Data("After".utf8))
    }

    func testMaximumReplacementProofsStayWithinLocalVersionIndexBudget() throws {
        var state = VaultHistoryState()
        state.undo = (1...100).map { _ in UUID() }
        var entries = [String: String]()
        for index in 1...100 {
            entries[textRecoveryDigest(Data("A\(index)".utf8))] = textRecoveryDigest(Data("B\(index)".utf8))
        }
        let records = Dictionary(uniqueKeysWithValues: state.undo.map { ($0, entries) })
        let bytes = try JSONEncoder().encode(records)
        state.replacementProofs = try JSONDecoder().decode(ReplacementContinuity.self, from: bytes)
        let encoded = try JSONEncoder().encode(state)
        XCTAssertLessThan(encoded.count, 1_500_000)
        let restored = try VaultHistoryState.decode(encoded)
        let request = VaultPendingAction(record: try XCTUnwrap(state.undo.first), direction: .undo)
        let root = FileManager.default.temporaryDirectory
        XCTAssertNotNil(restored.replacementProofs?.evidence(for: request, root: root))
    }

    private func archiveAfterReplacement(_ vault: OperationFixture) async throws {
        let others = (1...100).map { "Other-\($0).md" }
        for path in others { try vault.save(path, "Separate") }
        try vault.save("B.md", "Separate")
        let note = Note(path: "A.md", source: "Before", modified: .distantPast)
        try vault.save(note.path, note.source)
        let review = try VaultReplacementQuery(find: "Before", replacement: "After").review([note], root: vault.root)
        _ = try await vault.operations.replace(review, selected: [note.path])
        try await vault.run(.bulk(paths: others, action: .archive))
        try await vault.run(.bulk(paths: [note.path, "B.md"], action: .archive))
    }
}
