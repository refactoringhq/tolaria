import XCTest
@testable import TolariaCore

final class LocalVersionRestoreTests: XCTestCase {
    private let path = "Notes/June.md"
    private let prior = "\u{FEFF}---\r\ntype: Note\r\n---\r\n# Café 🪴\r\n"
    private let current = "# New heading\nLatest"

    func testProposalCreatesOnlyAProtectedSiblingAndUndoLeavesTheOriginalAlone() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        XCTAssertEqual(copy.path, "Notes/june-recovered.md")
        XCTAssertNotEqual(copy.id, saved().id)
        XCTAssertFalse(fixture.exists(copy.path))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
        let protected = try await fixture.operations.retainPrivateFiles([copy.path])
        XCTAssertTrue(protected.contains(copy.path))
        let applied = try await fixture.operations.createRestoredCopy(copy)
        XCTAssertTrue(applied.moved.isEmpty)
        XCTAssertEqual(applied.changedPaths, [copy.path])
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
        try await fixture.operations.undo()
        XCTAssertFalse(fixture.exists(copy.path))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
        try await fixture.operations.redo()
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
        try await fixture.operations.undo()
        XCTAssertFalse(fixture.exists(copy.path))
    }

    func testUndoRejectsAnIdenticalButUnrelatedReplacementAcrossRestart() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        _ = try await fixture.operations.createRestoredCopy(copy)
        let file = fixture.root.appending(path: copy.path)
        try Data(prior.utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
        let clean = try await reopened.recover()
        XCTAssertFalse(clean.resumedAction)
    }

    func testUndoAndRedoFollowConsecutiveDraftReplacementsOfARecoveredCopy() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        _ = try await fixture.operations.createRestoredCopy(copy)
        try await fixture.disk.save(DraftWrite(path: copy.path, content: "One", expected: prior))
        try await fixture.disk.save(DraftWrite(path: copy.path, content: "Two", expected: "One"))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(copy.path), Data("One".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        XCTAssertFalse(fixture.exists(copy.path))
        try await reopened.redo()
        try await reopened.redo()
        try await reopened.redo()
        XCTAssertEqual(try fixture.bytes(copy.path), Data("Two".utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
    }

    func testAnUndoLinkCannotAdoptAByteIdenticalReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        _ = try await fixture.operations.createRestoredCopy(copy)
        try await fixture.disk.save(DraftWrite(path: copy.path, content: "One", expected: prior))
        try await fixture.operations.undo()
        let file = fixture.root.appending(path: copy.path)
        try Data(prior.utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        await expectVaultError { try await fixture.operations.undo() }
        await expectVaultError { try await fixture.operations.redo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
    }

    func testUndoNeverPublishesPrivateContentsIntoAnUnrelatedEmptyFile() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(path, "Private")
        try await fixture.disk.save(DraftWrite(path: path, content: "", expected: "Private"))
        let file = fixture.root.appending(path: path)
        try Data().write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        await expectVaultError { try await reopened.undo() }
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try fixture.bytes(path), Data())
        let recovered = try await reopened.recover()
        XCTAssertFalse(recovered.resumedAction)
    }

    func testReplayRetiresUnexecutedUndoWhenTheCopyWasExternallyReplaced() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        let change = try await fixture.operations.createRestoredCopy(copy)
        let record = try XCTUnwrap(change.completedSubmission)
        let directory = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        let index = directory.appending(path: "history.json")
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: index))
        var state = try XCTUnwrap(json as? [String: Any])
        state["pending"] = ["record": record.uuidString, "direction": ["undo": [String: Any]()],
                            "identifier": UUID().uuidString, "step": 0] as [String: Any]
        try JSONSerialization.data(withJSONObject: state).write(to: index, options: .atomic)
        let file = fixture.root.appending(path: copy.path)
        try Data(prior.utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        let recovered = try await fixture.operations.recover()
        XCTAssertTrue(recovered.resumedAction)
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        let next = try await fixture.operations.recover()
        XCTAssertFalse(next.resumedAction)
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
    }

    func testReplayAfterPublishedMoveRetiresAMissingCopyAndKeepsThePreviousUndo() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let file = try await interruptAfterMove(in: fixture)
        try FileManager.default.removeItem(at: file)
        try await verifySupersededMove(in: fixture)
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
    }

    func testReplayAfterPublishedMoveDoesNotAdoptAnIdenticalReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let file = try await interruptAfterMove(in: fixture)
        try Data(prior.utf8).write(to: file, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(file))
        try await verifySupersededMove(in: fixture)
        XCTAssertEqual(LocalVersionIdentity(file), replacement)
        XCTAssertEqual(try Data(contentsOf: file), Data(prior.utf8))
    }

    func testUsesAnUnusedSiblingAndRejectsLateCollisionWithoutOverwritingIt() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        try fixture.save("Notes/JUNE-RECOVERED.MARKDOWN", "Earlier copy")
        try fixture.save("Notes/june-recovered-2.md/Child.md", "Folder")
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        XCTAssertEqual(copy.path, "Notes/june-recovered-3.md")
        try fixture.save(copy.path, "New occupant")
        await expectVaultError { _ = try await fixture.operations.createRestoredCopy(copy) }
        XCTAssertEqual(try fixture.bytes(copy.path), Data("New occupant".utf8))
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
    }

    func testNoExtraFilesForAnEmbeddedImageAndNoDuplicateTypeDefinition() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let image = "---\r\nstatus: Ready\r\n---\r\n# Photo\r\n![](photo.jpg)"
        try fixture.save(path, image)
        try fixture.save("Notes/photo.jpg", Data([1, 2, 3]))
        try await fixture.disk.save(DraftWrite(path: path, content: current, expected: image))
        let history = try await fixture.operations.localVersions(for: saved())
        let version = try XCTUnwrap(history.versions.first)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        _ = try await fixture.operations.createRestoredCopy(copy)
        let files = try FileManager.default.contentsOfDirectory(atPath: fixture.root.appending(path: "Notes").path)
        XCTAssertEqual(Set(files), ["June.md", "june-recovered.md", "photo.jpg"])
        XCTAssertEqual(try fixture.bytes(copy.path), Data(image.utf8))
        XCTAssertEqual(try fixture.bytes("Notes/photo.jpg"), Data([1, 2, 3]))
        let type = "---\ntype: Type\n---\n# Book"
        let special = "Book.md"
        try fixture.save(special, type)
        try await fixture.disk.save(DraftWrite(path: special, content: current, expected: type))
        let note = Note(path: special, source: current, modified: .distantPast)
        let types = try await fixture.operations.localVersions(for: note)
        let old = try XCTUnwrap(types.versions.first)
        await expectVaultError { _ = try await fixture.operations.restoreCopyProposal(for: note, version: old) }
    }

    func testRejectsWrongTokenAndByteDifferentButVisuallyIdenticalSource() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let rewritten = prior.replacingOccurrences(of: "é", with: "e\u{301}")
        XCTAssertEqual(prior, rewritten)
        XCTAssertNotEqual(Data(prior.utf8), Data(rewritten.utf8))
        let forged = [
            LocalNoteVersion(id: UUID(), source: prior),
            LocalNoteVersion(id: version.id, source: rewritten),
            LocalNoteVersion(id: version.id, source: "Different")
        ]
        for request in forged {
            await expectVaultError {
                _ = try await fixture.operations.restoreCopyProposal(for: saved(), version: request)
            }
        }
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
    }

    func testRejectsASiblingTokenEvenWhenTheCurrentAndPreviousBytesMatch() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let sibling = "Other/June.md"
        try fixture.save(sibling, prior)
        try await fixture.disk.save(DraftWrite(path: sibling, content: current, expected: prior))
        let other = Note(path: sibling, source: current, modified: .distantPast)
        await expectVaultError { _ = try await fixture.operations.restoreCopyProposal(for: other, version: version) }
    }

    func testRejectsStalePreviewAndAnUnchangedVersionFromAnEarlierCycle() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        try await fixture.disk.save(DraftWrite(path: path, content: prior, expected: current))
        await expectVaultError { _ = try await fixture.operations.restoreCopyProposal(for: saved(), version: version) }
        let cycle = Note(path: path, source: prior, modified: .distantPast)
        let history = try await fixture.operations.localVersions(for: cycle)
        XCTAssertTrue(history.versions.contains(version))
        await expectVaultError { _ = try await fixture.operations.restoreCopyProposal(for: cycle, version: version) }
        XCTAssertEqual(try fixture.bytes(path), Data(prior.utf8))
    }

    func testReplacementWithIdenticalBytesCannotReuseTheOriginalFileHistory() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        try Data(current.utf8).write(to: fixture.root.appending(path: path), options: .atomic)
        await expectVaultError { _ = try await fixture.operations.restoreCopyProposal(for: saved(), version: version) }
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
    }

    func testReplacementAfterApprovalIsNeverOverwrittenByTheCopy() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        let source = fixture.root.appending(path: path)
        try Data(current.utf8).write(to: source, options: .atomic)
        let replacement = try XCTUnwrap(LocalVersionIdentity(source))
        _ = try await fixture.operations.createRestoredCopy(copy)
        XCTAssertEqual(LocalVersionIdentity(source), replacement)
        XCTAssertEqual(try fixture.bytes(path), Data(current.utf8))
        XCTAssertEqual(try fixture.bytes(copy.path), Data(prior.utf8))
    }
}

private extension LocalVersionRestoreTests {
    func interruptAfterMove(in fixture: OperationFixture) async throws -> URL {
        let version = try await save(in: fixture)
        let copy = try await fixture.operations.restoreCopyProposal(for: saved(), version: version)
        let change = try await fixture.operations.createRestoredCopy(copy)
        let record = try XCTUnwrap(change.completedSubmission)
        let directory = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        let index = directory.appending(path: "history.json")
        let json = try JSONSerialization.jsonObject(with: Data(contentsOf: index))
        var state = try XCTUnwrap(json as? [String: Any])
        var undo = try XCTUnwrap(state["undo"] as? [String])
        XCTAssertEqual(undo.popLast(), record.uuidString)
        state["undo"] = undo
        state["pending"] = ["record": record.uuidString, "direction": ["submit": [String: Any]()],
                            "identifier": UUID().uuidString, "step": 1] as [String: Any]
        try JSONSerialization.data(withJSONObject: state).write(to: index, options: .atomic)
        return fixture.root.appending(path: copy.path)
    }

    func verifySupersededMove(in fixture: OperationFixture) async throws {
        let recovered = try await fixture.operations.recover()
        XCTAssertTrue(recovered.resumedAction)
        let next = try await fixture.operations.recover()
        XCTAssertFalse(next.resumedAction)
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(prior.utf8))
    }

    func saved() -> Note {
        Note(path: path, source: current, modified: .distantPast)
    }

    func save(in fixture: OperationFixture) async throws -> LocalNoteVersion {
        try fixture.save(path, prior)
        try await fixture.disk.save(DraftWrite(path: path, content: current, expected: prior))
        let history = try await fixture.operations.localVersions(for: saved())
        return try XCTUnwrap(history.versions.first)
    }
}
