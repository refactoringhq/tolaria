import XCTest
@testable import TolariaCore

final class ReplacementRetirementTests: XCTestCase {
    func testPurgingOneNoteRetainsAnotherNotesDisplacedBytesOnly() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let writer = try FileHandle(forWritingTo: vault.root.appending(path: "B.md"))
        defer { try? writer.close() }
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        try writer.write(contentsOf: Data("Elsewhere".utf8))
        try writer.synchronize()
        try await vault.run(.delete(path: "A.md"))
        let items = try await vault.operations.trashItems()
        try await vault.operations.purgeTrash(XCTUnwrap(items.first))
        let copies = try await vault.operations.recoveredReplacements()
        XCTAssertEqual(copies.map(\.path), ["B.md", "B.md"])
        let other = try await vault.operations.readReplacement(XCTUnwrap(copies.first(where: \.displaced)))
        XCTAssertEqual(other, "Elsewhere")
        XCTAssertFalse(vault.exists("A.md"))
        XCTAssertEqual(try vault.bytes("B.md"), Data("New B".utf8))
    }

    func testPurgingARenamedNoteKeepsLateWritesToThePreviousOccupant() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let writer = try FileHandle(forWritingTo: vault.root.appending(path: "B.md"))
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        try await vault.run(.move(from: "B.md", to: "C.md"))
        try await vault.run(.move(from: "A.md", to: "B.md"))
        try await vault.run(.delete(path: "B.md"))
        let items = try await vault.operations.trashItems()
        try await vault.operations.purgeTrash(XCTUnwrap(items.first))
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let retained = try ReplacementRecovery(record: directory.appending(path: review.id.uuidString))
        XCTAssertEqual(retained?.edits.map(\.path), ["B.md"])
        try writer.write(contentsOf: Data("Late edit to C".utf8))
        try writer.close()
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let copies = try await reopened.recoveredReplacements()
        XCTAssertEqual(copies.map(\.path), ["B.md", "B.md"])
        let source = try await reopened.readReplacement(XCTUnwrap(copies.first(where: \.displaced)))
        XCTAssertEqual(source, "Late edit to C")
        XCTAssertEqual(try vault.bytes("C.md"), Data("New B".utf8))
        XCTAssertFalse(vault.exists("B.md"))
    }

    func testPurgingUnrelatedIdenticalBytesCannotDiscardAPreviousOccupantsWrites() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let file = vault.root.appending(path: "A.md")
        let writer = try FileHandle(forWritingTo: file)
        _ = try await vault.operations.replace(review, selected: ["A.md"])
        try FileManager.default.moveItem(at: file, to: vault.root.appending(path: "Keep.md"))
        try vault.save("A.md", "New A")
        try await vault.run(.delete(path: "A.md"))
        let items = try await vault.operations.trashItems()
        try await vault.operations.purgeTrash(XCTUnwrap(items.first))
        try writer.write(contentsOf: Data("Late edit to Keep".utf8))
        try writer.close()
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let copies = try await reopened.recoveredReplacements()
        let source = try await reopened.readReplacement(XCTUnwrap(copies.first(where: \.displaced)))
        XCTAssertEqual(source, "Late edit to Keep")
        XCTAssertEqual(try vault.bytes("Keep.md"), Data("New A".utf8))
    }

    func testLegacyPurgeWithoutLineageUsesDelayedExpiryOnRelaunch() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        try await vault.run(.delete(path: "B.md"))
        let items = try await vault.operations.trashItems()
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let index = directory.appending(path: "history.json")
        var state = try VaultHistoryState.read(from: index)
        try state.beginPurge(XCTUnwrap(items.first), directory: directory, index: index) { id in
            let file = directory.appending(path: id.uuidString + "/plan.json")
            return try JSONDecoder().decode(VaultOperationPlan.self, from: Data(contentsOf: file))
        }
        let prior = try XCTUnwrap(state.purge)
        state.purge = TrashPurge(items: prior.items, records: prior.records, retained: prior.retained)
        try JSONEncoder().encode(state).write(to: index, options: .atomic)
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        try await reopened.recover()
        let retained = try ReplacementRecovery(record: directory.appending(path: review.id.uuidString))
        XCTAssertEqual(Set(retained?.edits.map(\.path) ?? []), ["A.md", "B.md"])
        XCTAssertNotNil(retained?.slots.retirement)
        XCTAssertNil(try VaultHistoryState.read(from: index).purge)
    }

    func testDiscardingRedoCannotOrphanAnOpenHandle() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        _ = try await vault.operations.replace(review, selected: ["A.md"])
        let writer = try FileHandle(forWritingTo: vault.root.appending(path: "A.md"))
        try await vault.operations.undo()
        try await vault.run(.createFolder(path: "Unrelated"))
        let quiet = try await vault.operations.recoveredReplacements()
        XCTAssertTrue(quiet.isEmpty)
        try writer.write(contentsOf: Data("Newer than Undo".utf8))
        try writer.close()
        let reopened = VaultOperations(root: vault.root, home: vault.home)
        let copies = try await reopened.recoveredReplacements()
        let displaced = try XCTUnwrap(copies.first(where: \.displaced))
        let source = try await reopened.readReplacement(displaced)
        XCTAssertEqual(source, "Newer than Undo")
        XCTAssertEqual(try vault.bytes("A.md"), Data("Old A".utf8))
    }

    func testAbandonedStagingMarkerDoesNotHideRecoveredChanges() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let review = try prepare(vault)
        let writer = try FileHandle(forWritingTo: vault.root.appending(path: "B.md"))
        _ = try await vault.operations.replace(review, selected: ["B.md"])
        try writer.write(contentsOf: Data("Changed elsewhere".utf8))
        try writer.close()
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let orphan = directory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: orphan, withIntermediateDirectories: false)
        try Data().write(to: ReplacementSlots.marker(in: orphan))
        let items = try await vault.operations.recoveredReplacements()
        XCTAssertEqual(items.count, 2)
        XCTAssertTrue(items.allSatisfy { $0.path == "B.md" })
    }

    private func prepare(_ vault: OperationFixture) throws -> VaultReplacement {
        let notes = try ["A", "B"].map { name in
            try vault.save(name + ".md", "Old " + name)
            return Note(path: name + ".md", source: "Old " + name, modified: .distantPast)
        }
        return try VaultReplacementQuery(find: "Old", replacement: "New").review(notes, root: vault.root)
    }
}
