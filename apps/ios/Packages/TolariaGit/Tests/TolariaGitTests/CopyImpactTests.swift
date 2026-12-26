#if os(macOS)
import XCTest
@testable import TolariaGit

final class CopyImpactTests: XCTestCase {
    func testOfflineReviewDistinguishesEditsCommitsAndIgnoredFiles() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("private.txt\n", path: ".gitignore")
        try await vault.clone()
        let initial = try await vault.client.removalImpact(at: vault.root)
        XCTAssertFalse(initial.modified)
        XCTAssertFalse(initial.unpublished)
        XCTAssertFalse(initial.privateFiles)
        try vault.save("Private", at: vault.root.appending(path: "private.txt"))
        try vault.save("Work")
        let dirty = try await vault.client.removalImpact(at: vault.root)
        XCTAssertTrue(dirty.modified)
        XCTAssertTrue(dirty.privateFiles)
        _ = try await vault.commit()
        let committed = try await vault.client.removalImpact(at: vault.root)
        XCTAssertTrue(committed.unpublished)
        XCTAssertFalse(committed.modified)
        XCTAssertTrue(committed.privateFiles)
    }
}
#endif
