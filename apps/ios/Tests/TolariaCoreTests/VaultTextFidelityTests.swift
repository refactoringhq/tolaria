import XCTest
@testable import TolariaCore

final class VaultTextFidelityTests: XCTestCase {
    func testNativeIndexPreservesBOMWithoutChangingReactNativeIndex() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Note.md"
        let source = "\u{FEFF}---\nstatus: Open\n---\n# Note\n"
        try fixture.save(path, source)
        let file = fixture.root.appendingPathComponent(path)
        let legacy = try String(contentsOf: file, encoding: .utf8)
        let index = WorkspaceFileIndex(root: fixture.root)
        let json = try index.json()
        let bridge = try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: Any]
        let rows = try XCTUnwrap(bridge?["files"] as? [[String: Any]])
        XCTAssertEqual(rows.first?["content"] as? String, legacy)
        XCTAssertEqual(rows.first?["contentDigest"] as? String, textRecoveryDigest(Data(legacy.utf8)))
        let native = try index.read()
        let files = try XCTUnwrap(native["files"] as? [[String: Any]])
        XCTAssertEqual(files.first?["content"] as? String, source)
        XCTAssertEqual(try fixture.bytes(path), Data(source.utf8))
    }

    func testIndexSelectionSaveAndUndoAgreeOnExactMarkdownBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Notes/Cafe.md"
        let original = "\u{FEFF}# Cafe\u{301}\r\n🪴\r\n"
        let updated = original + "More\r\n"
        try fixture.save(path, original)

        let snapshot = try await fixture.disk.snapshot()
        let file = try XCTUnwrap(snapshot.files.first { $0.path == path })
        let indexed = try XCTUnwrap(file.source)
        let selected = try await fixture.disk.readSelection(path)
        let read = try await fixture.disk.read(path)
        XCTAssertEqual(Data(indexed.utf8), Data(original.utf8))
        XCTAssertEqual(file.textDigest, textRecoveryDigest(Data(original.utf8)))
        XCTAssertEqual(Data(selected.utf8), Data(original.utf8))
        XCTAssertEqual(Data(read.utf8), Data(original.utf8))

        try await fixture.disk.save(DraftWrite(path: path, content: updated, expected: selected))
        XCTAssertEqual(try fixture.bytes(path), Data(updated.utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes(path), Data(original.utf8))
        try await fixture.operations.redo()
        XCTAssertEqual(try fixture.bytes(path), Data(updated.utf8))
    }

    func testInvalidUTF8AfterBOMIsRejectedWithoutReplacingBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let path = "Broken.md"
        let bytes = Data([0xef, 0xbb, 0xbf, 0x23, 0x20, 0xc3])
        try fixture.save(path, bytes)
        await expectVaultError { _ = try await fixture.disk.snapshot() }
        await expectVaultError { _ = try await fixture.disk.readSelection(path) }
        await expectVaultError { _ = try await fixture.disk.read(path) }
        XCTAssertEqual(try fixture.bytes(path), bytes)
    }
}
