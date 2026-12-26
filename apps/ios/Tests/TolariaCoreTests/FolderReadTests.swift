import XCTest
@testable import TolariaCore

final class FolderReadTests: XCTestCase {
    private let index = FolderIndex(notes: [Note(path: "Note.md", source: "Original", modified: .distantPast)])

    private func linked(_ fixture: VaultStorageFixture) async throws -> FolderPublication {
        try fixture.seed()
        try fixture.write("Original", to: "Provider/Note.md")
        let library = try await fixture.store.linkFolder(url: fixture.home.appending(path: "Provider"))
        return FolderPublication(home: fixture.home, root: try XCTUnwrap(library.active).root)
    }

    func testReadWhileMutationLockHeldAndAccessExpiresAfterMerge() async throws {
        let fixture = try VaultStorageFixture(self)
        let transfer = try await linked(fixture)
        try fixture.write("Incoming", to: "Provider/Note.md")
        let capture = Capture()
        let outcome = try await transfer.run(index: index) { reader in
            await capture.keep(reader)
            await self.checkReadDuringWriteBarrier(reader)
        }
        let last = await capture.reader
        let expired = try XCTUnwrap(last)
        XCTAssertThrowsError(try expired.read("Note.md"))
        XCTAssertTrue(outcome.needsRefresh)
        let disk = VaultDisk(root: await transfer.root, home: fixture.home)
        let received = try await disk.read("Note.md")
        XCTAssertEqual(received, "Incoming")
    }

    private func checkReadDuringWriteBarrier(_ reader: FolderReader) async {
        let started = expectation(description: "Another thread owns the workspace lock")
        let release = DispatchSemaphore(value: 0)
        DispatchQueue.global().async {
            workspaceMutationLock.lock()
            defer { workspaceMutationLock.unlock() }
            started.fulfill()
            if release.wait(timeout: .now() + 4) == .timedOut { XCTFail("Read waited on the mutation lock") }
        }
        await fulfillment(of: [started], timeout: 2)
        defer { release.signal() }
        XCTAssertEqual(try reader.read("Note.md"), "Original")
        XCTAssertThrowsError(try reader.read("../Provider/Note.md"))
        XCTAssertThrowsError(try reader.read("missing.md"))
    }

    func testAProviderFailureRevokesAccessAndNormalReadsStillRecover() async throws {
        let fixture = try VaultStorageFixture(self)
        let transfer = try await linked(fixture)
        try FileManager.default.removeItem(at: fixture.home.appending(path: "Provider"))
        let capture = Capture()
        do {
            _ = try await transfer.run(index: index) { await capture.keep($0) }
            XCTFail("The provider was removed")
        } catch { }
        let last = await capture.reader
        let expired = try XCTUnwrap(last)
        XCTAssertThrowsError(try expired.read("Note.md"))
        let root = await transfer.root
        var writer = try managedWorkspaceText(root.absoluteString, home: fixture.home)
        writer.afterStage = { if $0 == .published { throw CancellationError() } }
        XCTAssertThrowsError(try writer.write("Note.md", content: "Recovered"))
        let after = try await VaultDisk(root: root, home: fixture.home).read("Note.md")
        XCTAssertEqual(after, "Recovered")
    }

    func testAnUnlinkedCheckoutNeverExposesAReader() async throws {
        let fixture = try OperationFixture()
        defer { XCTAssertNoThrow(try fixture.close()) }
        let transfer = FolderPublication(home: fixture.home, root: fixture.root)
        do {
            _ = try await transfer.run(index: index) { _ in XCTFail("Local vault received a read bypass") }
            XCTFail("Not a Files vault")
        } catch { XCTAssertEqual((error as? CocoaError)?.code, .fileNoSuchFile) }
    }
}

private actor Capture {
    var reader: FolderReader?
    func keep(_ reader: FolderReader) { self.reader = reader }
}
