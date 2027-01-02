import XCTest
@testable import TolariaCore

final class ReplacementExpiryTests: XCTestCase {
    func testExpiredCopiesWaitForAnUptimeResetAndPreserveUnrelatedWrites() async throws {
        let vault = try OperationFixture()
        defer { try? vault.close() }
        let notes = try ["A", "B"].map { name in
            try vault.save(name + ".md", "Old " + name)
            return Note(path: name + ".md", source: "Old " + name, modified: .distantPast)
        }
        let review = try VaultReplacementQuery(find: "Old", replacement: "New").review(notes, root: vault.root)
        _ = try await vault.operations.replace(review, selected: ["A.md", "B.md"])
        let file = try FileHandle(forWritingTo: vault.root.appending(path: "B.md"))
        defer { try? file.close() }
        try await vault.operations.undo()
        try await vault.run(.createFolder(path: "Unrelated"))
        let directory = try VaultOperationHistory.location(root: vault.root, home: vault.home)
        let record = directory.appending(path: review.id.uuidString)
        let before = try XCTUnwrap(ReplacementRecovery(record: record))
        let timestamp = try XCTUnwrap(before.slots.retirement?.uptime)
        try ReplacementExpiry.sweep(root: vault.root, directory: directory) { timestamp + 1 }
        XCTAssertEqual(try ReplacementRecovery(record: record)?.entries.count, 2)
        try file.write(contentsOf: Data("Last write".utf8))
        try file.close()
        try ReplacementExpiry.sweep(root: vault.root, directory: directory) { timestamp / 2 }
        let archive = try XCTUnwrap(ReplacementRecovery(record: record))
        XCTAssertEqual(archive.edits.map(\.path), ["B.md"])
        XCTAssertFalse(FileManager.default.fileExists(atPath: try before.slot(at: 0).path))
        let items = try await vault.operations.recoveredReplacements()
        let other = try await vault.operations.readReplacement(XCTUnwrap(items.first(where: \.displaced)))
        XCTAssertEqual(other, "Last write")
        // A retained recovery copy is final. Another open must not restart
        // retirement or reconsider it for deletion on the next reboot.
        var checks = 0
        for _ in 0..<2 {
            try ReplacementExpiry.sweep(root: vault.root, directory: directory) {
                checks += 1
                return timestamp + 10
            }
        }
        XCTAssertEqual(checks, 0)
    }
}
