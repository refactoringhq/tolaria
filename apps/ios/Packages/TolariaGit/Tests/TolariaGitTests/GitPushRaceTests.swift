#if os(macOS)
import XCTest
@testable import TolariaGit

final class GitPushRaceTests: XCTestCase {
    func testFreshFetchAndMergeAfterAnotherDeviceWinsPushRace() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await prepare(vault)
        let result = try await compete(vault) {
            let path = "Desktop.md"
            guard !FileManager.default.fileExists(atPath: vault.other.appending(path: path).path) else { return }
            try vault.changeRemote("Remote", path: path)
        }
        XCTAssertEqual(result, .updated)
        XCTAssertEqual(try vault.read("Desktop.md"), "Remote")
        XCTAssertEqual(try vault.run(["show", "HEAD:Phone.md"], in: vault.origin), "Local")
        XCTAssertEqual(try vault.run(["show", "HEAD:Desktop.md"], in: vault.origin), "Remote")
    }

    func testThirdCompetingUpdateStopsWithBothHistoriesIntact() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await prepare(vault)
        do {
            _ = try await compete(vault) {
                try vault.changeRemote(UUID().uuidString, path: "Desktop.md")
            }
            XCTFail("Continuously competing pushes must stop")
        } catch GitFailure.remoteChanged {}
        XCTAssertEqual(try vault.run(["rev-list", "--count", "HEAD"], in: vault.origin), "5")
        XCTAssertEqual(try vault.read("Phone.md"), "Local")
        XCTAssertEqual(try vault.run(["status", "--porcelain"], in: vault.root), "")
        let later = try await vault.sync()
        XCTAssertEqual(later, .updated)
    }

    func testLocalEditsDuringPushPreventRetry() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await prepare(vault)
        do {
            _ = try await compete(vault) {
                try vault.changeRemote("Remote", path: "Desktop.md")
                try vault.save("Unsaved")
            }
            XCTFail("Retried over a local change")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Unsaved")
        XCTAssertEqual(try vault.run(["rev-list", "--count", "HEAD"], in: vault.origin), "3")
    }

    func testLateEditDuringSelectedPushStaysPendingUntilNextCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Selected")
        let review = try await vault.client.commitReview(at: vault.root)
        _ = try await vault.submit(review.selection(paths: ["Note.md"]))
        do {
            _ = try await compete(vault) { try vault.save("Later edit") }
            XCTFail("Reported later edits as pushed")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Selected")
        XCTAssertEqual(try vault.read(), "Later edit")
        let pending = try await vault.client.commitReview(at: vault.root)
        XCTAssertEqual(pending.files.map(\.path), ["Note.md"])
        _ = try await vault.submit(pending.selection(paths: ["Note.md"]))
        let result = try await vault.sync()
        XCTAssertEqual(result, .pushed)
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Later edit")
    }

    func testLateEditDuringMergePushPreservesBothUpdates() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await prepare(vault)
        try vault.changeRemote("Incoming")
        do {
            _ = try await compete(vault) { try vault.save("Edited after checkout") }
            XCTFail("Reported a clean checkout after a concurrent edit")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "Edited after checkout")
        XCTAssertEqual(try vault.run(["show", "HEAD:Phone.md"], in: vault.origin), "Local")
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Incoming")
    }

    func testPullRemovingIgnoreRuleCannotAcknowledgeNewlyVisibleFile() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try vault.changeRemote("Local.md\n", path: ".gitignore")
        try await vault.clone()
        try vault.save("Private", at: vault.root.appending(path: "Local.md"))
        try vault.changeRemote("# obsolete\n", path: ".gitignore")
        do {
            _ = try await vault.sync()
            XCTFail("Reported an untracked note as synced after checkout")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(".gitignore"), "# obsolete\n")
        XCTAssertEqual(try vault.read("Local.md"), "Private")
        XCTAssertEqual(try vault.run(["status", "--porcelain"], in: vault.root), "?? Local.md")
    }

    func testConflictDecisionIsNeverReusedAfterCompetingPush() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Local")
        _ = try await vault.commit()
        try vault.changeRemote("Remote")
        guard case .conflicts(let review) = try await vault.sync() else { return XCTFail("Missing conflict") }
        let choice = GitResolution(review: review, choices: ["Note.md": .local])
        let result = try await vault.client.sync(
            at: vault.root, remote: vault.origin, author: vault.author, resolution: choice
        ) { event in
            guard event.phase == .push, event.total == 0 else { return }
            do { try vault.changeRemote("Changed again") } catch { XCTFail("Competing fixture update failed") }
        }
        guard case .conflicts(let fresh) = result else { return XCTFail("Reused a past decision") }
        XCTAssertNotEqual(fresh.remote, review.remote)
        XCTAssertEqual(try vault.read(), "Local")
        XCTAssertEqual(try vault.run(["show", "HEAD:Note.md"], in: vault.origin), "Changed again")
    }

    func testUpstreamAmendedCommitSyncsCleanlyWithoutStaleTrackingRef() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.run(["commit", "--amend", "-m", "Rewritten upstream"], in: vault.other)
        try vault.run(["push", "--force", "origin", "HEAD"], in: vault.other)
        let result = try await vault.sync()
        XCTAssertEqual(result, .updated)
        XCTAssertEqual(try vault.run(["rev-parse", "HEAD"], in: vault.root),
                       try vault.run(["rev-parse", "HEAD"], in: vault.origin))
    }

    func testPushRaceStatusClassificationDistinguishesRacesFromPolicyRejections() {
        XCTAssertTrue(GitTransport.isPushRaceStatus("non-fast-forward"))
        XCTAssertTrue(GitTransport.isPushRaceStatus(
            "cannot lock ref 'refs/heads/main': is at abcdef1 but expected 1234567"
        ))
        XCTAssertTrue(GitTransport.isPushRaceStatus(
            "cannot lock ref 'refs/heads/main': reference already exists"
        ))
        XCTAssertFalse(GitTransport.isPushRaceStatus(
            "cannot lock ref 'refs/heads/a/b': 'refs/heads/a' exists; cannot create 'refs/heads/a/b'"
        ))
        XCTAssertFalse(GitTransport.isPushRaceStatus("protected branch hook declined (non-fast-forward policy)"))
        XCTAssertFalse(GitTransport.isPushRaceStatus("permission denied"))
    }

    private func prepare(_ vault: GitFixture) async throws {
        try await vault.clone()
        try vault.save("Local", at: vault.root.appending(path: "Phone.md"))
        _ = try await vault.commit()
    }

    private func compete(_ vault: GitFixture, update: @escaping @Sendable () throws -> Void) async throws -> GitSync {
        try await vault.client.sync(at: vault.root, remote: vault.origin, author: vault.author) { event in
            guard event.phase == .push, event.total == 0 else { return }
            do { try update() } catch { XCTFail("Competing fixture update failed") }
        }
    }
}
#endif
