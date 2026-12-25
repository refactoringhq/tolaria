#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitPreviewTests: XCTestCase {
    func testPreviewsStayLocalAndBoundUTF8WithoutSplittingCharacters() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let prefix = String(repeating: "a", count: 31_999)
        try vault.save(prefix + "🌙")
        _ = try await vault.commit()
        try vault.changeRemote("Remote")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        let index = vault.root.appending(path: ".git/index")
        let bytes = try Data(contentsOf: index)
        try FileManager.default.moveItem(at: vault.origin, to: vault.base.appending(path: "offline.git"))
        let previews = try await vault.client.previews(at: vault.root, review: review)
        XCTAssertEqual(previews.count, 1)
        XCTAssertEqual(previews.first?.path, "Note.md")
        XCTAssertEqual(previews.first?.local, .text(prefix, truncated: true))
        XCTAssertEqual(previews.first?.remote, .text("Remote", truncated: false))
        XCTAssertEqual(try Data(contentsOf: index), bytes)
        XCTAssertEqual(try vault.read(), prefix + "🌙")
    }

    func testDeletedAndBinaryVersionsRemainDistinct() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try Data([0, 0xFF, 1]).write(to: vault.root.appending(path: "Note.md"))
        _ = try await vault.commit()
        try vault.run(["rm", "Note.md"])
        try vault.changeRemote("Retained", path: "Other.md")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        let previews = try await vault.client.previews(at: vault.root, review: review)
        XCTAssertEqual(previews.first?.local, .binary)
        XCTAssertEqual(previews.first?.remote, .deleted)
    }

    func testPreviewRejectsReplacedRemoteTipAndUncommittedChanges() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.changeRemote("Remote")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        try vault.changeRemote("Updated")
        try vault.run(["fetch", "origin"], in: vault.root)
        do {
            _ = try await vault.client.previews(at: vault.root, review: review)
            XCTFail("Accepted superseded remote tip")
        } catch GitFailure.staleReview {}
        guard case .conflicts(let next) = try await vault.sync() else { return XCTFail("Missing conflict") }
        try vault.save("Edited")
        do {
            _ = try await vault.client.previews(at: vault.root, review: next)
            XCTFail("Accepted newer worktree bytes")
        } catch GitFailure.staleReview {}
    }

    func testStartupRecoverySkipsStatusAndResumesCheckoutWhenNeeded() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        let index = vault.root.appending(path: ".git/index")
        let original = try Data(contentsOf: index)
        try Data("invalid index".utf8).write(to: index)
        try await vault.client.recover(at: vault.root)
        try original.write(to: index)
        try vault.changeRemote("Incoming")
        try vault.run(["fetch", "origin"], in: vault.root)
        let before = try vault.run(["rev-parse", "HEAD"], in: vault.root)
        let target = try vault.run(["rev-parse", "origin/main"], in: vault.root)
        let intent: [String: Any] = ["version": 1, "branch": "main", "before": before, "target": target]
        let file = vault.root.appending(path: ".git/tolaria-checkout.json")
        try JSONSerialization.data(withJSONObject: intent).write(to: file)
        try await vault.client.recover(at: vault.root)
        XCTAssertEqual(try vault.read(), "Incoming")
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
    }
}
#endif
