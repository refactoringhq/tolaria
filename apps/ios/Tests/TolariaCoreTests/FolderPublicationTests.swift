import XCTest
@testable import TolariaCore

final class FolderPublicationTests: XCTestCase {
    private func linked() async throws -> (VaultStorageFixture, FolderPublication) {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        try fixture.write("Original", to: "Provider/Note.md")
        let library = try await fixture.store.linkFolder(url: fixture.home.appending(path: "Provider"))
        let root = try XCTUnwrap(library.active).root
        return (fixture, FolderPublication(home: fixture.home, root: root))
    }

    private func index(_ source: String) -> FolderIndex {
        FolderIndex(notes: [Note(path: "Note.md", source: source, modified: .distantPast)])
    }

    func testIncomingChangesReindexWhileNoChangeAndUploadKeepTheLiveIndex() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        let noChange = try await transfer.run(index: index("Original"))
        XCTAssertFalse(noChange.needsRefresh)
        let file = root.appending(path: "Note.md")
        try Data("Local".utf8).write(to: file)
        let sent = try await transfer.run(index: index("Local"))
        XCTAssertFalse(sent.needsRefresh)
        XCTAssertEqual(try Data(contentsOf: fixture.home.appending(path: "Provider/Note.md")), Data("Local".utf8))
        try fixture.write("Received", to: "Provider/Note.md")
        let downloaded = try await transfer.run(index: index("Local"))
        XCTAssertTrue(downloaded.needsRefresh)
        XCTAssertEqual(try Data(contentsOf: file), Data("Received".utf8))
    }

    func testResolutionRefreshesEvenIfTheFollowupPassHasNoChanges() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        let file = root.appending(path: "Note.md")
        try Data("Local".utf8).write(to: file)
        try fixture.write("Incoming", to: "Provider/Note.md")
        let conflict = try await transfer.run(index: index("Local"))
        let review = try XCTUnwrap(conflict.review)
        XCTAssertTrue(conflict.needsRefresh)
        let choice = try await transfer.run(index: index("Local"), review: review, choices: ["Note.md": "remote"])
        XCTAssertNil(choice.review)
        XCTAssertTrue(choice.needsRefresh)
        XCTAssertEqual(try Data(contentsOf: file), Data("Incoming".utf8))
    }

    func testRawJournalRecoveryForcesRefreshBeforeAnOutboundPass() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        var writer = try managedWorkspaceText(root.absoluteString, home: fixture.home)
        writer.afterStage = { if $0 == .published { throw CancellationError() } }
        XCTAssertThrowsError(try writer.write("Note.md", content: "Recovered"))
        let operations = VaultOperations(root: root, home: fixture.home)
        let first = try await operations.recover()
        XCTAssertTrue(first.needsRefresh)
        let second = try await operations.recover()
        XCTAssertFalse(second.needsRefresh)
        let sent = try await transfer.run(index: index("Recovered"))
        XCTAssertFalse(sent.needsRefresh)
        XCTAssertEqual(try Data(contentsOf: fixture.home.appending(path: "Provider/Note.md")), Data("Recovered".utf8))
    }

    func testAnUnindexedLocalChangeAndSubsequentRetryBothRequireRefresh() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        let live = index("Original")
        try Data("Outside".utf8).write(to: root.appending(path: "Note.md"))
        let uploaded = try await transfer.run(index: live)
        XCTAssertTrue(uploaded.needsRefresh)
        let retry = try await transfer.run(index: live)
        XCTAssertTrue(retry.needsRefresh)
        XCTAssertEqual(try Data(contentsOf: fixture.home.appending(path: "Provider/Note.md")), Data("Outside".utf8))
    }

    func testNewLocalFileAndDeletedFileInvalidateTheIndex() async throws {
        let (_, transfer) = try await linked()
        let root = await transfer.root
        let live = index("Original")
        let new = root.appending(path: "Extra.md")
        try Data("Added".utf8).write(to: new)
        let added = try await transfer.run(index: live)
        XCTAssertTrue(added.needsRefresh)
        try FileManager.default.removeItem(at: new)
        try FileManager.default.removeItem(at: root.appending(path: "Note.md"))
        let removed = try await transfer.run(index: live)
        XCTAssertTrue(removed.needsRefresh)
    }

    func testAnEmptySourceFileGoingInvalidStillRequiresReloadOnRetry() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        try fixture.write("", to: "Provider/Sample.swift")
        _ = try await transfer.run(index: index("Original"))
        let disk = VaultDisk(root: root, home: fixture.home)
        let prior = try await disk.snapshot()
        var live = index("Original")
        live.resources = prior.files.compactMap(FolderIndex.Resource.init)
        try Data([0xff]).write(to: fixture.home.appending(path: "Provider/Sample.swift"))
        let received = try await transfer.run(index: live)
        XCTAssertTrue(received.needsRefresh)
        do {
            _ = try await disk.snapshot()
            XCTFail("The invalid text should fail indexing.")
        } catch { XCTAssertTrue(error is CocoaError) }
        let retry = try await transfer.run(index: live)
        XCTAssertTrue(retry.needsRefresh)
    }

    func testDeletingFolderWithFinderMetadataPublishesWithoutEmptyConflict() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        try fixture.write("Draft", to: "Provider/Archive/Sub.md")
        try fixture.write("meta", to: "Provider/Archive/.DS_Store")
        _ = try await transfer.run(index: index("Original"))
        try FileManager.default.removeItem(at: root.appending(path: "Archive"))
        let outcome = try await transfer.run(index: index("Original"))
        XCTAssertNil(outcome.review)
        XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.home.appending(path: "Provider/Archive").path))
    }

    func testDeletingFolderWithIgnoredGitMetadataFailsWithoutEmptyConflictReview() async throws {
        let (fixture, transfer) = try await linked()
        let root = await transfer.root
        try fixture.write("Draft", to: "Provider/Sub/Note.md")
        try fixture.write("ref: refs/heads/main\n", to: "Provider/Sub/.git/HEAD")
        _ = try await transfer.run(index: index("Original"))
        try FileManager.default.removeItem(at: root.appending(path: "Sub"))
        do {
            _ = try await transfer.run(index: index("Original"))
            XCTFail("Expected non-conflict failure for hidden .git directory")
        } catch let error as WorkspaceFileError {
            XCTAssertEqual(error, .externalChange)
        }
        XCTAssertEqual(
            try String(contentsOf: fixture.home.appending(path: "Provider/Sub/Note.md"), encoding: .utf8),
            "Draft"
        )
        XCTAssertTrue(
            FileManager.default.fileExists(atPath: fixture.home.appending(path: "Provider/Sub/.git/HEAD").path)
        )
    }
}
