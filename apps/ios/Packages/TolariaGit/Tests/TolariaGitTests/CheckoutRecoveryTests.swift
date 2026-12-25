#if os(macOS)
import XCTest
@testable import TolariaGit

final class CheckoutRecoveryTests: XCTestCase {
    func testResumesReactNativeCheckoutBeforeAnyWrites() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.interrupt()
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertFalse(dirty)
        XCTAssertEqual(try vault.read(), "Incoming")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.journal.path))
    }

    func testPartialCheckoutResumesWithoutLosingUnrelatedEdits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.changeRemote("Added", path: "New.md")
        try vault.interrupt()
        try vault.save("Incoming")
        try vault.save("Scratch", at: vault.root.appending(path: "Scratch.md"))
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertTrue(dirty)
        XCTAssertEqual(try vault.read("Scratch.md"), "Scratch")
        XCTAssertEqual(try vault.read("New.md"), "Added")
        XCTAssertEqual(try vault.run(["status", "--porcelain"], in: vault.root), "?? Scratch.md")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.journal.path))
    }

    func testRecoveryRefusesNewerEditsAndPreservesIntent() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.interrupt()
        try vault.save("More recent edit")
        do {
            _ = try await vault.client.isDirty(at: vault.root)
            XCTFail("Recovery must report the interrupted checkout")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.read(), "More recent edit")
        XCTAssertTrue(FileManager.default.fileExists(atPath: vault.journal.path))
    }

    func testCorruptJournalStopsNewCommit() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("invalid", at: vault.journal)
        try vault.save("Unsaved work")
        do {
            _ = try await vault.commit()
            XCTFail("Committed across an invalid checkout journal")
        } catch GitFailure.unsafeRepository {}
        XCTAssertTrue(FileManager.default.fileExists(atPath: vault.journal.path))
    }

    func testCompletedIntentClearsWithoutOverwritingLaterEdits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.interrupt()
        try vault.run(["merge", "--ff-only", "origin/main"], in: vault.root)
        try vault.save("Later")
        let dirty = try await vault.client.isDirty(at: vault.root)
        XCTAssertTrue(dirty)
        XCTAssertEqual(try vault.read(), "Later")
        XCTAssertFalse(FileManager.default.fileExists(atPath: vault.journal.path))
    }

    func testStagedVersionSurvivesAdditionalUncommittedEdits() async throws {
        let vault = try GitFixture()
        defer { try? vault.close() }
        try await vault.clone()
        try vault.save("Staged")
        try vault.run(["add", "Note.md"], in: vault.root)
        try vault.save("Different")
        do {
            _ = try await vault.commit()
            XCTFail("Changed an independently staged version")
        } catch GitFailure.dirty {}
        XCTAssertEqual(try vault.run(["show", ":Note.md"], in: vault.root), "Staged")
        XCTAssertEqual(try vault.read(), "Different")
    }
}

private extension GitFixture {
    var journal: URL { root.appending(path: ".git/tolaria-checkout.json") }

    func interrupt() throws {
        try changeRemote("Incoming")
        try run(["fetch", "origin"], in: root)
        let before = try run(["rev-parse", "HEAD"], in: root)
        let target = try run(["rev-parse", "origin/main"], in: root)
        let value: [String: Any] = ["version": 1, "branch": "main", "before": before, "target": target]
        try JSONSerialization.data(withJSONObject: value).write(to: journal)
    }
}
#endif
