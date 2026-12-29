#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitResolutionTests: XCTestCase {
    func testRemoteDeletionRemainsPendingUntilExplicitChoice() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.run(["rm", "Note.md"])
        try vault.changeRemote("Remote", path: "Another.md")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        do {
            _ = try await vault.sync(GitResolution(review: review, choices: [:]))
            XCTFail("Accepted an incomplete decision")
        } catch GitFailure.staleReview {}
        XCTAssertEqual(try vault.read(), "Local")
        _ = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .remote]))
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.root.appending(path: "Note.md").path))
        XCTAssertEqual(try vault.read("Another.md"), "Remote")
    }

    func testConflictReviewPreservesLaterLocalEdit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Device")
        _ = try await vault.commit()
        try vault.changeRemote("Remote")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        try vault.save("Editing")
        do {
            _ = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .remote]))
            XCTFail("Overwrote uncommitted changes")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Editing")
    }

    func testLocalChoiceIncludesUnrelatedIncomingFiles() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Phone")
        _ = try await vault.commit()
        try vault.changeRemote("Desktop")
        try vault.changeRemote("Other", path: "Other.md")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        _ = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .local]))
        XCTAssertEqual(try vault.read(), "Phone")
        XCTAssertEqual(try vault.read("Other.md"), "Other")
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Phone")
    }

    func testBothChoiceAvoidsCaseInsensitiveCollisionInMergedIndex() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.changeRemote("Remote")
        try vault.changeRemote("Taken", path: "note (remote).md")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        let outcome = try await vault.sync(GitResolution(review: review, choices: ["Note.md": .both]))
        XCTAssertEqual(outcome, .updated)
        XCTAssertEqual(try vault.read("Note.md"), "Local")
        XCTAssertEqual(try vault.read("Note (remote 2).md"), "Remote")
        XCTAssertEqual(try vault.read("note (remote).md"), "Taken")
    }
}
#endif
