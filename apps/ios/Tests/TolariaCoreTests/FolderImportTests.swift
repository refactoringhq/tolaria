import XCTest
@testable import TolariaCore

final class FolderImportTests: XCTestCase {
    private let copies = "Documents/Local Vaults"
    private let grants = "Library/Application Support/TolariaLinkedFolders"

    func testInvalidTextLeavesNoCopyOrBookmarkAndARepairedRetrySyncs() async throws {
        let fixture = try await prepared()
        let note = fixture.home.appending(path: "Provider/Trip.md")
        let bytes = Data([0xff, 0x00, 0x80])
        try bytes.write(to: note)
        try await checkFailure(fixture, stage: .importFolder)
        XCTAssertEqual(try Data(contentsOf: note), bytes)
        try fixture.write("Original", to: "Provider/Trip.md")
        try await checkRetry(fixture)
    }

    func testFailedCatalogBackupLeavesTheOriginalVaultAndNoExtraPair() async throws {
        let fixture = try await prepared()
        let blocked = fixture.home.appending(path: fixture.catalog + ".backup")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        try await checkFailure(fixture, stage: .catalog)
        try FileManager.default.removeItem(at: blocked)
        try await checkRetry(fixture)
    }

    func testCannotImportTheDirectoryThatWillContainTheWorkingCopy() async throws {
        let fixture = try await prepared()
        try await checkFailure(fixture, stage: .importFolder, folder: copies)
    }

    func testCannotLinkTheLiveCatalogOrItsSubdirectoriesAsProviderData() async throws {
        let fixture = try await prepared()
        let folder = "Documents/.tolaria-mobile-config"
        try fixture.write("Private settings", to: folder + "/Settings/Private.md")
        try await checkFailure(fixture, stage: .importFolder, folder: folder)
        try await checkFailure(fixture, stage: .importFolder, folder: folder + "/Settings")
        XCTAssertEqual(try text(fixture, folder + "/Settings/Private.md"), "Private settings")
    }

    func testFailedCreationDoesNotAddAnEmptyDirectory() async throws {
        let fixture = try await prepared()
        let blocked = fixture.home.appending(path: fixture.catalog + ".backup")
        try FileManager.default.createDirectory(at: blocked, withIntermediateDirectories: false)
        await expectVaultError { _ = try await fixture.store.create(name: "New folder") }
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
    }

    func testCancellationWhileWaitingToImportKeepsThePreviousSelection() async throws {
        let fixture = try await prepared()
        let source = fixture.home.appending(path: "Provider")
        let operation = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            return try await fixture.store.linkFolder(url: source)
        }
        do {
            _ = try await operation.value
            XCTFail("Cancelled folder opened")
        } catch is CancellationError {}
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "getting-started")
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
        XCTAssertEqual(try children(fixture, grants), ["older.json"])
    }

    private func prepared() async throws -> VaultStorageFixture {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        _ = try await fixture.store.start()
        try fixture.write("Original", to: "Provider/Trip.md")
        try fixture.write("Unlisted draft", to: copies + "/local-older/Private.md")
        try fixture.write("Unrelated state", to: grants + "/older.json")
        return fixture
    }

    private func checkFailure(
        _ fixture: VaultStorageFixture, stage: TelemetryEvent.Stage, folder: String = "Provider"
    ) async throws {
        let primary = fixture.home.appending(path: fixture.catalog)
        let before = try Data(contentsOf: primary)
        do {
            _ = try await fixture.store.linkFolder(url: fixture.home.appending(path: folder))
            XCTFail("Accepted the failed import")
        } catch let failure as FolderOpenFailure {
            XCTAssertEqual(failure.stage, stage)
        }
        XCTAssertEqual(try Data(contentsOf: primary), before)
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active?.id, "getting-started")
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older"])
        XCTAssertEqual(try children(fixture, grants), ["older.json"])
        XCTAssertEqual(try text(fixture, copies + "/local-older/Private.md"), "Unlisted draft")
        XCTAssertEqual(try text(fixture, grants + "/older.json"), "Unrelated state")
    }

    private func checkRetry(_ fixture: VaultStorageFixture) async throws {
        let source = fixture.home.appending(path: "Provider")
        let imported = try await fixture.store.linkFolder(url: source)
        let active = try XCTUnwrap(imported.active)
        let reopened = try await fixture.store.start()
        XCTAssertEqual(reopened.active, active)
        let session = try LinkedWorkspaceStore(home: fixture.home).session(active.root.absoluteString)
        XCTAssertEqual(try children(fixture, copies), ["getting-started", "local-older", active.root.lastPathComponent])
        XCTAssertEqual(try children(fixture, grants), ["older.json", session.stateFile.lastPathComponent])
        let note = active.root.appending(path: "Trip.md")
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Original")
        try fixture.write("Edited outside", to: "Provider/Trip.md")
        XCTAssertTrue(try session.sync())
        XCTAssertEqual(try String(contentsOf: note, encoding: .utf8), "Edited outside")
        try Data("Edited inside".utf8).write(to: note)
        XCTAssertFalse(try session.sync())
        XCTAssertEqual(try text(fixture, "Provider/Trip.md"), "Edited inside")
    }

    private func children(_ fixture: VaultStorageFixture, _ path: String) throws -> Set<String> {
        try Set(FileManager.default.contentsOfDirectory(atPath: fixture.home.appending(path: path).path))
    }

    private func text(_ fixture: VaultStorageFixture, _ path: String) throws -> String {
        try String(contentsOf: fixture.home.appending(path: path), encoding: .utf8)
    }
}
