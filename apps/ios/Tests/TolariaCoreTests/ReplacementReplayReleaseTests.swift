import XCTest
@testable import TolariaCore

final class ReplacementReplayReleaseTests: XCTestCase {
    func testInterruptedRedoPreservesTheOriginalEvenWhenRedoIsDiscarded() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await replace(vault)
        try await vault.operations.undo()
        try await interrupt(vault, undo: false)
        try await expectRecovery("Old", vault: vault)
        try await vault.run(.createFolder(path: "Keep"))
        try await expectRecovery("Old", vault: vault)
        XCTAssertEqual(try vault.bytes("Moved.md"), Data("New".utf8))
    }

    func testInterruptedUndoPreservesRevisedTextAfterTheOriginalIsMoved() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await replace(vault)
        try await interrupt(vault, undo: true)
        try await expectRecovery("New", vault: vault)
        XCTAssertEqual(try vault.bytes("Moved.md"), Data("Old".utf8))
    }

    func testPurgeReplaySurvivesOnlyAMarkerRemaining() throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let id = UUID()
        let record = directory.appending(path: id.uuidString)
        try FileManager.default.createDirectory(at: record, withIntermediateDirectories: true)
        try Data().write(to: ReplacementSlots.marker(in: record))
        let purge = TrashPurge(items: [], records: [id], retained: [])
        try purge.clean(in: directory)
        try purge.clean(in: directory)
        XCTAssertFalse(FileManager.default.fileExists(atPath: record.path))
    }

    func testARecreatedVaultSeesOnlyItsOwnDisplacedEdits() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        try await replace(vault, late: "First vault")
        try FileManager.default.moveItem(at: vault.root, to: vault.home.appending(path: "Detached"))
        try FileManager.default.createDirectory(at: vault.root, withIntermediateDirectories: false)
        try await replace(vault, late: "New vault")
        let copies = try await vault.operations.recoveredReplacements()
        XCTAssertEqual(copies.count, 2)
        try await expectRecovery("New vault", vault: vault)
    }

    private func interrupt(_ vault: OperationFixture, undo: Bool) async throws {
        let interrupted = VaultOperations(root: vault.root, home: vault.home) { _ in
            throw CocoaError(.fileWriteUnknown)
        }
        do {
            if undo { try await interrupted.undo() } else { try await interrupted.redo() }
            XCTFail("Did not interrupt after the exchange")
        } catch CocoaError.fileWriteUnknown {}
        try moveNote(vault)
        _ = try await vault.operations.recover()
    }

    private func moveNote(_ vault: OperationFixture) throws {
        try FileManager.default.moveItem(at: vault.root.appending(path: "A.md"),
                                         to: vault.root.appending(path: "Moved.md"))
    }

    private func expectRecovery(_ text: String, vault: OperationFixture) async throws {
        let items = try await vault.operations.recoveredReplacements()
        var values: [String] = []
        for item in items { values.append(try await vault.operations.readReplacement(item)) }
        XCTAssertTrue(values.contains(text), "Available versions: \(values)")
    }

    private func replace(_ vault: OperationFixture, late: String? = nil) async throws {
        try vault.save("A.md", "Old")
        let note = Note(path: "A.md", source: "Old", modified: .distantPast)
        let review = try VaultReplacementQuery(find: "Old", replacement: "New").review([note], root: vault.root)
        let writer = try late.map { _ in try FileHandle(forWritingTo: vault.root.appending(path: note.path)) }
        _ = try await vault.operations.replace(review, selected: [note.path])
        if let writer, let late {
            try writer.write(contentsOf: Data(late.utf8))
            try writer.close()
        }
    }
}
