import XCTest
@testable import TolariaCore

final class UploadProtectionTests: XCTestCase {
    func testMovingAnIgnoredNoteSurvivesDeleteUndoAndRestart() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Private.md", "Confidential")
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        try protection.remember(["Private.md"])
        try await fixture.run(.move(from: "Private.md", to: "Unlisted.md"))
        try await fixture.run(.delete(path: "Unlisted.md"))
        let reopened = VaultOperations(root: fixture.root, home: fixture.home)
        try await reopened.undo()
        let recovered = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        XCTAssertEqual(try recovered.paths(), ["Private.md", "Unlisted.md"])
        try await reopened.redo()
        XCTAssertEqual(try protection.paths(), ["Private.md", "Unlisted.md"])
    }

    func testFolderDisplacementsCoverNestedFilesInBothDirections() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Trip/A.md", "Ordinary note")
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        try protection.remember(["Trip/Archive/.env", "Trips/B.md"])
        try await fixture.run(.move(from: "Trip", to: "Away"))
        XCTAssertTrue(try protection.paths().contains("Away/Archive/.env"))
        XCTAssertFalse(try protection.paths().contains("Aways/B.md"))
        try protection.remember(["Away/A.md"])
        try await fixture.operations.undo()
        XCTAssertTrue(try protection.paths().contains("Trip/A.md"))
        try protection.remember(["Trip/photo.jpg"])
        try await fixture.operations.redo()
        XCTAssertTrue(try protection.paths().contains("Away/photo.jpg"))
    }

    func testKeepBothProtectsTheNewNameBeforeWritingBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Their version")
        var draft = DraftBuffer(path: "A.md", original: "Initial")
        draft.text = "My version"
        let copy = try await fixture.disk.keepBoth(draft)
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        XCTAssertTrue(try protection.paths().contains(copy.path))
    }

    func testDamagedProtectionAbortsMoveBeforeChangingTheVault() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("Private.md", "Confidential")
        let protection = try VaultUploadProtection(root: fixture.root, home: fixture.home)
        try protection.remember(["Private.md"])
        let directory = try VaultOperationHistory.location(root: fixture.root, home: fixture.home)
        try Data("bad".utf8).write(to: directory.appending(path: "private-paths.json"))
        await expectVaultError { _ = try await fixture.run(.move(from: "Private.md", to: "A.md")) }
        XCTAssertFalse(fixture.exists("A.md"))
        XCTAssertTrue(fixture.exists("Private.md"))
    }
}
