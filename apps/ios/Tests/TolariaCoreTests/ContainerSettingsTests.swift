import XCTest
@testable import TolariaCore

final class ContainerSettingsTests: XCTestCase {
    private let config = "Documents/.tolaria-mobile-config/"
    private let settings = """
    { "allNotes":{"noteListProperties":["status"]}, "defaultNoteWidth" :"wide",
      "future":{"exact":12345678901234567890123,"emoji":"🪴"} }
    """

    func testNativeSettingsSurviveRepeatedInstallationsAndKeepCurrentExpoName() throws {
        let start = try VaultStorageFixture(self)
        let store = storage(start)
        let saved = try store.save(defaultNoteWidth: .wide, replacing: store.read())
        let second = try installedCopy(start)
        let restored = try storage(second).read()
        XCTAssertEqual(restored.bytes, saved.bytes)
        XCTAssertEqual(try contents(second), saved.source)
        var draft = restored.draft(for: .inbox)
        draft.fields = ["tags"]
        let changed = try storage(second).save(draft, replacing: restored)
        XCTAssertThrowsError(try storage(second).save(defaultNoteWidth: .normal, replacing: saved))
        let third = try installedCopy(second)
        let reopened = try storage(third).read()
        XCTAssertEqual(reopened.bytes, changed.bytes)
        XCTAssertEqual(reopened.defaultNoteWidth, .wide)
        XCTAssertEqual(reopened.fields(for: .inbox), ["tags"])
        XCTAssertEqual(try contents(third), changed.source)
    }

    func testLegacyExpoFilesAreBoundOnReadAndEachVaultMigratesIndependently() throws {
        let start = try VaultStorageFixture(self)
        let git = "Documents/Git Vaults/desk"
        let secondConfig = #"{"defaultNoteWidth":"normal"}"#
        try start.write(settings, to: path(start, slash: false))
        try start.write(secondConfig, to: path(start, vault: git))
        XCTAssertEqual(try storage(start).read().source, settings)
        XCTAssertEqual(try storage(start, vault: git).read().source, secondConfig)
        let next = try installedCopy(start)
        let local = try storage(next).read()
        XCTAssertEqual(local.source, settings)
        XCTAssertEqual(try contents(next), settings)
        XCTAssertEqual(local.fields(for: .all), ["status"])
        XCTAssertFalse(exists(next, path(next, vault: git)))
        XCTAssertEqual(try contents(next, file: path(start, vault: git)), secondConfig)
        let updated = try storage(next).save(defaultNoteWidth: .normal, replacing: local)
        XCTAssertEqual(updated.source, settings.replacingOccurrences(of: "wide", with: "normal"))
        XCTAssertEqual(try storage(next, vault: git).read().source, secondConfig)
        XCTAssertEqual(try contents(next), updated.source)
    }

    func testUnboundOrphanNeverGuessedAndExternalRootRejected() throws {
        let start = try VaultStorageFixture(self)
        let old = path(start)
        try start.write(settings, to: old)
        let next = try installedCopy(start)
        let store = storage(next)
        XCTAssertNil(try store.read().source)
        XCTAssertFalse(exists(next, path(next)))
        _ = try store.save(defaultNoteWidth: .normal, replacing: store.read())
        XCTAssertEqual(try contents(next, file: old), settings)
        XCTAssertThrowsError(try VaultListStore(home: next.home, root: start.root).read())
        XCTAssertEqual(try contents(start), settings)
    }

    func testConflictingCurrentAndRecordedFilesStopReadsAndStaleWrites() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        let original = try storage(start).read()
        let next = try installedCopy(start)
        let conflicting = #"{"allNotes":{"noteListProperties":["tags"]}}"#
        try next.write(conflicting, to: path(next))
        let store = storage(next)
        XCTAssertThrowsError(try store.read())
        XCTAssertThrowsError(try store.save(defaultNoteWidth: .normal, replacing: original))
        XCTAssertEqual(try contents(next, file: path(start)), settings)
        XCTAssertEqual(try contents(next), conflicting)
    }

    func testBothSlashVariantsAreAmbiguousEvenOnFirstRead() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        try start.write("{}", to: path(start, slash: false))
        XCTAssertThrowsError(try storage(start).read())
        XCTAssertEqual(try contents(start), settings)
        XCTAssertEqual(try contents(start, file: path(start, slash: false)), "{}")
    }

    func testPriorExpoSymlinkCannotReadOrOverwriteAnotherVault() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        _ = try storage(start).read()
        let next = try installedCopy(start)
        let old = next.home.appending(path: path(start))
        try FileManager.default.removeItem(at: old)
        try FileManager.default.createSymbolicLink(at: old, withDestinationURL: start.home.appending(path: path(start)))
        XCTAssertThrowsError(try storage(next).read())
        XCTAssertFalse(exists(next, path(next)))
        XCTAssertEqual(try contents(start), settings)
    }

    func testMissingRegisteredFileStopsSilentResetAfterMove() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        let original = try storage(start).read()
        let next = try installedCopy(start)
        try FileManager.default.removeItem(at: next.home.appending(path: path(start)))
        XCTAssertThrowsError(try storage(next).read())
        XCTAssertThrowsError(try storage(next).save(defaultNoteWidth: .normal, replacing: original))
        XCTAssertFalse(exists(next, path(next)))
    }

    func testRetryAfterPublishingIdenticalBytesCanFinishAndSave() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        _ = try storage(start).read()
        let next = try installedCopy(start)
        try next.write(settings, to: path(next))
        let store = storage(next)
        let recovered = try store.read()
        XCTAssertEqual(recovered.source, settings)
        let saved = try store.save(defaultNoteWidth: .normal, replacing: recovered)
        XCTAssertEqual(try store.read().source, saved.source)
        XCTAssertEqual(try contents(next, file: path(start)), settings)
    }

    func testInvalidPriorSettingsAreNeverPublished() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        _ = try storage(start).read()
        let next = try installedCopy(start)
        try next.write("{bad", to: path(start))
        XCTAssertThrowsError(try storage(next).read())
        XCTAssertFalse(exists(next, path(next)))
        XCTAssertEqual(try contents(next, file: path(start)), "{bad")
    }

    func testSubstitutedIndexFilenameCannotRedirectMigration() throws {
        let start = try VaultStorageFixture(self)
        let foreign = path(start, vault: "Documents/Local Vaults/other")
        try start.write(settings, to: path(start))
        try start.write("{}", to: foreign)
        _ = try storage(start).read()
        let next = try installedCopy(start)
        let index = config + "list-settings-index-v1.json"
        let record = try contents(next, file: index)
        XCTAssertFalse(record.contains(start.home.path))
        let redirected = record.replacingOccurrences(
            of: String(path(start).dropFirst(config.count)), with: String(foreign.dropFirst(config.count))
        )
        XCTAssertNotEqual(redirected, record)
        try next.write(redirected, to: index)
        XCTAssertThrowsError(try storage(next).read())
        XCTAssertFalse(exists(next, path(next)))
        XCTAssertEqual(try contents(next, file: foreign), "{}")
        XCTAssertEqual(try contents(next, file: index), redirected)
    }

    func testPriorSlashVariantsCannotDivergeAfterRegistration() throws {
        let start = try VaultStorageFixture(self)
        try start.write(settings, to: path(start))
        _ = try storage(start).read()
        try start.write("{}", to: path(start, slash: false))
        let next = try installedCopy(start)
        XCTAssertThrowsError(try storage(next).read())
        XCTAssertFalse(exists(next, path(next)))
        XCTAssertEqual(try contents(next, file: path(start)), settings)
        XCTAssertEqual(try contents(next, file: path(start, slash: false)), "{}")
    }

    func testSharedUpdatePreservesOriginAndRejectsCrossVaultResults() throws {
        let start = try VaultStorageFixture(self)
        let store = storage(start)
        let original = try store.read()
        let other = storage(start, vault: "Documents/Local Vaults/other")
        let foreign = try other.save(defaultNoteWidth: .normal, replacing: other.read())
        XCTAssertThrowsError(try store.write(replacing: original) { foreign })
        XCTAssertFalse(exists(start, path(start)))
        let saved = try store.write(replacing: original) { try original.applying(defaultNoteWidth: .wide) }
        XCTAssertEqual(saved.origin, original.origin)
        let next = try installedCopy(start)
        XCTAssertEqual(try storage(next).read().defaultNoteWidth, .wide)
    }

    private func storage(_ fixture: VaultStorageFixture, vault: String? = nil) -> VaultListStore {
        let root = vault.map { fixture.home.appending(path: $0) } ?? fixture.root
        return VaultListStore(home: fixture.home, root: root)
    }

    private func path(_ fixture: VaultStorageFixture, vault: String? = nil, slash: Bool = true) -> String {
        let root = storage(fixture, vault: vault).root.absoluteString
        return config + VaultListStore.filename(root + (slash ? "/" : ""))
    }

    private func contents(_ fixture: VaultStorageFixture, file: String? = nil) throws -> String {
        try String(contentsOf: fixture.home.appending(path: file ?? path(fixture)), encoding: .utf8)
    }

    private func exists(_ fixture: VaultStorageFixture, _ name: String) -> Bool {
        FileManager.default.fileExists(atPath: fixture.home.appending(path: name).path)
    }

    private func installedCopy(_ current: VaultStorageFixture) throws -> VaultStorageFixture {
        let next = try VaultStorageFixture(self)
        try FileManager.default.copyItem(
            at: current.home.appending(path: "Documents"), to: next.home.appending(path: "Documents")
        )
        return next
    }
}
