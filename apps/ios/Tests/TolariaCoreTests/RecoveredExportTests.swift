import XCTest
@testable import TolariaCore

final class RecoveredExportTests: XCTestCase {
    private let path = "Notes/Large.md"
    private let chunk = Data((String(repeating: "a", count: 65_532) + "📖").utf8)

    func testBeyondTextLimitExportsTheFullFileInAPrivateSnapshot() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let held = try await displaced(in: vault)
        let item = try await largeItem(in: vault, writing: held)
        let prepared = try await vault.operations.largeRecoveredExport(item)
        let exported = try XCTUnwrap(prepared)
        XCTAssertEqual(exported.file.url.lastPathComponent, "Large.md")
        XCTAssertFalse(exported.file.url.path.hasPrefix(vault.root.path + "/"))
        XCTAssertEqual(exported.size, Int64(130 * chunk.count))
        try held.write(contentsOf: Data("Later edit".utf8))
        try held.close()
        let input = try FileHandle(forReadingFrom: exported.file.url)
        defer { try? input.close() }
        for _ in 1...130 {
            let bytes = try input.read(upToCount: chunk.count)
            XCTAssertTrue(bytes == chunk)
        }
        XCTAssertTrue(try input.read(upToCount: 1)?.isEmpty ?? true)
        XCTAssertEqual(try vault.bytes(path), Data("Updated".utf8))
        do {
            _ = try await vault.operations.largeRecoveredExport(item)
            XCTFail("Accepted an obsolete file after the next edit")
        } catch WorkspaceFileError.externalChange {}
    }

    func testSmallCopyStillUsesTheMarkdownReader() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let held = try await displaced(in: vault)
        try held.write(contentsOf: Data("Second writer".utf8))
        try held.close()
        let items = try await vault.operations.recoveredReplacements()
        let copy = try XCTUnwrap(items.first(where: \.displaced))
        let large = try await vault.operations.largeRecoveredExport(copy)
        XCTAssertNil(large)
        let text = try await vault.operations.readReplacement(copy)
        XCTAssertEqual(text, "Second writer")
    }

    private func displaced(in vault: OperationFixture) async throws -> FileHandle {
        try vault.save(path, "Before")
        let current = Note(path: path, source: "Before", modified: .distantPast)
        let query = VaultReplacementQuery(find: "Before", replacement: "Updated")
        let review = try query.review([current], root: vault.root)
        let file = try FileHandle(forWritingTo: vault.root.appending(path: path))
        _ = try await vault.operations.replace(review, selected: [path])
        return file
    }

    private func largeItem(in vault: OperationFixture, writing file: FileHandle) async throws -> RecoveredReplacement {
        for _ in 1...130 { try file.write(contentsOf: chunk) }
        try file.synchronize()
        let changes = try await vault.operations.recoveredReplacements()
        return try XCTUnwrap(changes.first(where: \.displaced))
    }
}
