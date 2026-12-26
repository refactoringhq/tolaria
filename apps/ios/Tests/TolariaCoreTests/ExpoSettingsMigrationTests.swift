import XCTest
@testable import TolariaCore

final class ExpoSettingsMigrationTests: XCTestCase {
    // These are the exact React Native test vector and JSON.stringify key order.
    private let config = "Documents/.tolaria-mobile-config/"
    private let homes = "list-settings-homes-v1/"
    private let desk = "Documents/Local Vaults/desk"
    private let travel = "Documents/Git Vaults/travel"
    private let local = #"{"id":"desk","relative":"Documents/Local Vaults/desk"}"#
    private let git = #"{"id":"travel","relative":"Documents/Git Vaults/travel"}"#
    private let wide = """
    { "allNotes":{"noteListProperties":["status"]}, "defaultNoteWidth":"wide",
      "future":{"exact":12345678901234567890123,"emoji":"🪴"} }
    """
    private let narrow = #"{"defaultNoteWidth":"normal"}"#

    func testFirstSwiftLaunchAfterMoveRestoresBothNamesAndKeepsInactiveGitThroughAnotherMove() async throws {
        let start = try fixture()
        try record(start)
        try start.write(wide, to: config + "vault-qaxfwn.json")
        try start.write(narrow, to: config + "vault-19zgmd2.json")
        let current = try await start.store.start()
        XCTAssertEqual(current.active?.id, "desk")
        let restored = try storage(start, desk).read()
        XCTAssertEqual(restored.bytes, Data(wide.utf8))
        XCTAssertEqual(restored.fields(for: .all), ["status"])
        XCTAssertEqual(restored.defaultNoteWidth, .wide)
        XCTAssertEqual(try contents(start, filename(start, desk)), wide)
        XCTAssertFalse(exists(start, filename(start, travel)))
        let moved = try VaultStorageFixture(self)
        try FileManager.default.copyItem(
            at: start.home.appending(path: "Documents"), to: moved.home.appending(path: "Documents")
        )
        try FileManager.default.removeItem(at: moved.home.appending(path: config + homes))
        _ = try await moved.store.start()
        let other = try storage(moved, travel).read()
        XCTAssertEqual(other.bytes, Data(narrow.utf8))
        XCTAssertEqual(try contents(moved, filename(moved, travel)), narrow)
        XCTAssertEqual(try contents(moved, "vault-qaxfwn.json"), wide)
        XCTAssertEqual(try contents(moved, "vault-19zgmd2.json"), narrow)
    }

    func testSwiftEditsSurviveRelaunchWithAnOlderReceiptAndUntouchedOriginal() async throws {
        try await checkEdit(normalStartup: true)
    }

    func testOpeningFromRecoveryWithoutNormalStartupStillRestoresBeforeSaving() async throws {
        try await checkEdit(normalStartup: false)
    }

    private func checkEdit(normalStartup: Bool) async throws {
        let start = try fixture()
        try record(start)
        try start.write(wide, to: config + "vault-a2ux4o.json")
        if normalStartup { _ = try await start.store.start() }
        let store = storage(start, desk)
        let before = try store.read()
        XCTAssertEqual(before.source, wide)
        let changed = try store.save(defaultNoteWidth: .normal, replacing: before)
        _ = try await start.store.start()
        XCTAssertEqual(try store.read().source, wide.replacingOccurrences(of: "wide", with: "normal"))
        XCTAssertEqual(try store.read().bytes, changed.bytes)
        XCTAssertEqual(try contents(start, "vault-a2ux4o.json"), wide)
    }

    func testMatchingRecordWithOnlyOneActualFileAmongSeveralHomes() async throws {
        let start = try fixture()
        try record(start)
        try record(start, prefix: "7")
        try start.write(wide, to: config + "vault-a2ux4o.json")
        try start.write(narrow, to: config + "vault-ukx3q9.json")
        _ = try await start.store.start()
        XCTAssertEqual(try storage(start, desk).read().source, wide)
        XCTAssertEqual(try storage(start, travel).read().source, narrow)
    }

    func testNeverGuessesBetweenHomesOrBetweenSlashVariants() async throws {
        for alternate in ["vault-1uxqjkk.json", "vault-qaxfwn.json"] {
            let start = try fixture()
            try record(start)
            try record(start, prefix: "7")
            try start.write(wide, to: config + "vault-a2ux4o.json")
            try start.write(narrow, to: config + alternate)
            _ = try await start.store.start()
            XCTAssertThrowsError(try storage(start, desk).read())
            XCTAssertFalse(exists(start, filename(start, desk)))
            XCTAssertEqual(try contents(start, "vault-a2ux4o.json"), wide)
            XCTAssertEqual(try contents(start, alternate), narrow)
        }
    }

    func testRejectsWrongVaultIdentityDuplicateRootAndUntrustedRecordData() async throws {
        let other = local.replacingOccurrences(of: #""id":"desk""#, with: #""id":"guest""#)
        let invalid = #"{"id":"travel","relative":"Documents/../desk"}"#
        for source in [
            receipt(local + "," + other), receipt(local + "," + invalid),
            receipt(local, prefix: "7"), receipt(local) + "\n", "{"
        ] {
            let start = try fixture()
            try start.write(source, to: config + homes + "3264375947.json")
            try start.write(wide, to: config + "vault-a2ux4o.json")
            _ = try await start.store.start()
            XCTAssertThrowsError(try storage(start, desk).read())
            XCTAssertNil(try storage(start, travel).read().bytes)
            XCTAssertEqual(try contents(start, "vault-a2ux4o.json"), wide)
        }
        let start = try fixture()
        try start.write(receipt(other), to: config + homes + "3264375947.json")
        try start.write(wide, to: config + "vault-a2ux4o.json")
        _ = try await start.store.start()
        XCTAssertNil(try storage(start, desk).read().bytes)
    }

    func testDamagedRecordProtectsTheOnlyCopyUntilRepair() async throws {
        let start = try fixture()
        try record(start)
        try start.write("{unfinished", to: config + homes + "7.json")
        try start.write(wide, to: config + "vault-a2ux4o.json")
        try start.write(narrow, to: config + "vault-1uxqjkk.json")
        _ = try await start.store.start()
        let store = storage(start, desk)
        XCTAssertThrowsError(try store.read())
        XCTAssertFalse(exists(start, filename(start, desk)))
        try start.write(receipt(git, prefix: "7"), to: config + homes + "7.json")
        XCTAssertEqual(try store.read().source, wide)
        XCTAssertEqual(try contents(start, "vault-1uxqjkk.json"), narrow)
    }

    func testSymlinkReceiptIsIgnoredWithoutFollowingItsTarget() async throws {
        let start = try fixture()
        try start.write(receipt(local), to: config + homes + "external")
        let directory = start.home.appending(path: config + homes)
        try FileManager.default.createSymbolicLink(
            at: directory.appending(path: "3264375947.json"), withDestinationURL: directory.appending(path: "external")
        )
        try start.write(wide, to: config + "vault-a2ux4o.json")
        _ = try await start.store.start()
        XCTAssertThrowsError(try storage(start, desk).read())
        XCTAssertEqual(try contents(start, "vault-a2ux4o.json"), wide)
    }

    func testOnlyCanonicalReceiptNamesParticipateInMatching() async throws {
        let start = try fixture()
        try record(start)
        try start.write("{", to: config + homes + "notes.json")
        try start.write(receipt(local, prefix: "7"), to: config + homes + "07.json")
        try start.write(wide, to: config + "vault-a2ux4o.json")
        _ = try await start.store.start()
        XCTAssertEqual(try storage(start, desk).read().source, wide)
    }

    func testInvalidPriorTargetDoesNotBecomeWritableDefaults() async throws {
        let start = try fixture()
        try record(start)
        let path = start.home.appending(path: config + "vault-a2ux4o.json")
        try FileManager.default.createDirectory(at: path, withIntermediateDirectories: true)
        _ = try await start.store.start()
        XCTAssertThrowsError(try storage(start, desk).read())
        XCTAssertFalse(exists(start, filename(start, desk)))
    }

    func testSeparatePendingReceiptIsRecoveredBeforeBinding() async throws {
        let start = try fixture()
        let folder = start.home.appending(path: config + homes)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let recovery = try managedWorkspaceText(folder.absoluteString, home: start.home)
        let value = Data(receipt(local).utf8).base64EncodedString()
        let journal = """
        {"version":1,"path":"3264375947.json","content":"\(value)","identifier":null,"before":null}
        """
        try FileManager.default.createDirectory(at: recovery.journal.deletingLastPathComponent(),
                                                withIntermediateDirectories: true)
        try Data(journal.utf8).write(to: recovery.journal)
        try start.write(wide, to: config + "vault-a2ux4o.json")
        try FileManager.default.removeItem(at: folder)
        _ = try await start.store.start()
        XCTAssertThrowsError(try storage(start, desk).read())
        XCTAssertFalse(exists(start, filename(start, desk)))
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        _ = try await start.store.start()
        XCTAssertEqual(try storage(start, desk).read().source, wide)
        XCTAssertFalse(FileManager.default.fileExists(atPath: recovery.journal.path))
    }

    private func fixture() throws -> VaultStorageFixture {
        let start = try VaultStorageFixture(self)
        let catalog = """
        {"vaults":[{"id":"travel","label":"Travel","repositoryUrl":"https://github.com/x/y"}],
        "localVaults":[{"id":"desk","label":"Desk","directory":"Local Vaults/desk"}],"activeLocalId":"desk"}
        """
        try start.write(catalog, to: start.catalog)
        try start.write("Desk", to: desk + "/Note.md")
        try start.write("ref: refs/heads/main\n", to: travel + "/.git/HEAD")
        return start
    }

    private func receipt(_ roots: String, prefix: String = "3264375947") -> String {
        #"{"prefix":\#(prefix),"roots":[\#(roots)]}"#
    }

    private func record(_ start: VaultStorageFixture, prefix: String = "3264375947") throws {
        try start.write(receipt(git + "," + local, prefix: prefix), to: config + homes + prefix + ".json")
    }

    private func storage(_ start: VaultStorageFixture, _ path: String) -> VaultListStore {
        VaultListStore(home: start.home, root: start.home.appendingPathComponent(path, isDirectory: true))
    }

    private func filename(_ start: VaultStorageFixture, _ path: String) -> String {
        VaultListStore.filename(storage(start, path).root.absoluteString)
    }

    private func contents(_ start: VaultStorageFixture, _ name: String) throws -> String {
        try String(contentsOf: start.home.appending(path: config + name), encoding: .utf8)
    }

    private func exists(_ start: VaultStorageFixture, _ name: String) -> Bool {
        FileManager.default.fileExists(atPath: start.home.appending(path: config + name).path)
    }
}
