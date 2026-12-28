import XCTest
@testable import TolariaCore

final class LegacyMigrationTests: XCTestCase {
    let source = "Documents/Tolaria Vault/Home.md"
    let invalid = #"{"vaults":[],"localVaults":null}"#
    let empty = #"{"vaults":[],"localVaults":[]}"#

    private let desk = #"{"id":"desk","label":"Desk","directory":"Local Vaults/desk"}"#
    private let work = #"{"id":"work","label":"Studio","repositoryUrl":"https://github.com/example/work.git"}"#

    func testInvalidGitSelectionDoesNotRestoreForgottenVaultFromBackup() async throws {
        let fixture = try VaultStorageFixture(self)
        let current = #"{"vaults":[],"activeId":false,"localVaults":[\#(desk)],"activeLocalId":"desk"}"#
        let old = #"{"id":"old","label":"Old","directory":"Tolaria Vault"}"#
        let backup = #"{"vaults":[],"localVaults":[\#(old)],"activeLocalId":"old"}"#
        try fixture.write("Original", to: source)
        try fixture.write("New", to: "Documents/Local Vaults/desk/Current.md")
        try fixture.write(current, to: fixture.catalog)
        try fixture.write(backup, to: fixture.catalog + ".backup")
        let loaded = try await fixture.store.start()
        XCTAssertEqual(loaded.active?.id, "desk")
        XCTAssertEqual(loaded.vaults.map(\.id), ["desk"])
        try check(current, at: fixture.catalog, in: fixture)
        try check(backup, at: fixture.catalog + ".backup", in: fixture)
    }

    func testInvalidLocalSelectionKeepsActiveCheckoutAndAllVaultsAcrossSwitch() async throws {
        let fixture = try VaultStorageFixture(self)
        let current = #"{"vaults":[\#(work)],"activeId":"work","localVaults":[\#(desk)],"activeLocalId":{}}"#
        try fixture.write(current, to: fixture.catalog)
        try fixture.write("ref: refs/heads/main\n", to: "Documents/Git Vaults/work/.git/HEAD")
        try fixture.write("New", to: "Documents/Local Vaults/desk/Current.md")
        let loaded = try await fixture.store.start()
        XCTAssertEqual(loaded.active?.id, "work")
        _ = try await fixture.store.select("desk")
        try check(current, at: fixture.catalog + ".backup", in: fixture)
        let restarted = try await fixture.store.start()
        XCTAssertEqual(restarted.active?.id, "desk")
        XCTAssertEqual(restarted.vaults.map(\.id), ["desk", "work"])
    }

    func testNonStringSelectionsLeaveVaultsUnselected() async throws {
        let fixture = try VaultStorageFixture(self)
        let current = #"{"vaults":[\#(work)],"activeId":1,"localVaults":[\#(desk)],"activeLocalId":["desk"]}"#
        try fixture.write(current, to: fixture.catalog)
        let loaded = try await fixture.store.start()
        XCTAssertNil(loaded.active)
        XCTAssertEqual(loaded.vaults.map(\.id), ["desk", "work"])
        try check(current, at: fixture.catalog, in: fixture)
    }

    func testRejectsBrokenVaultEntriesAndAmbiguousSelections() throws {
        let fixture = try VaultStorageFixture(self)
        for current in [
            #"{"vaults":[{}],"activeId":false,"localVaults":[\#(desk)]}"#,
            #"{"vaults":[],"activeId":false,"localVaults":[\#(desk),\#(desk)]}"#,
            #"{"vaults":[\#(work)],"activeId":"work","localVaults":[\#(desk)],"activeLocalId":"desk"}"#
        ] {
            try fixture.write(current, to: fixture.catalog)
            XCTAssertThrowsError(try VaultCatalogFile(home: fixture.home).read())
            try check(current, at: fixture.catalog, in: fixture)
        }
    }

    func testNullLocalVaultsCannotBringBackAForgottenVaultOrOverwriteEvidence() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Original", to: source)
        try fixture.write(invalid, to: fixture.catalog)
        await expectVaultError { _ = try await fixture.store.start() }
        try check(invalid, at: fixture.catalog, in: fixture)
        try check("Original", at: source, in: fixture)
    }

    func testInvalidPrimaryUsesEmptyBackupAndKeepsItDuringNextSave() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Original", to: source)
        try fixture.write(invalid, to: fixture.catalog)
        try fixture.write(empty, to: fixture.catalog + ".backup")
        let current = try await fixture.store.start()
        XCTAssertTrue(current.vaults.isEmpty)
        let updated = try await fixture.store.create(name: "Today")
        XCTAssertEqual(updated.vaults.map(\.label), ["Today"])
        try check(empty, at: fixture.catalog + ".backup", in: fixture)
    }

    func testAbsentKeyMigratesLegacyFolderAndIgnoresAnUnknownGitSelection() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Original", to: source)
        try fixture.write(#"{"vaults":[],"activeId":"missing"}"#, to: fixture.catalog)
        let loaded = try await fixture.store.start()
        XCTAssertEqual(loaded.active?.id, "local-legacy")
        XCTAssertEqual(loaded.active?.label, "Tolaria Vault")
        let restarted = try await fixture.store.start()
        XCTAssertEqual(restarted.active, loaded.active)
        XCTAssertEqual(restarted.vaults.count, 1)
    }

    func testLegacyImportChecksReadabilityBeforeChangingTheCatalog() async throws {
        let fixture = try VaultStorageFixture(self)
        let original = #"{"vaults":[]}"#
        try fixture.write(original, to: fixture.catalog)
        try fixture.write("Original", to: source)
        let file = fixture.home.appendingPathComponent(source)
        try Data([0xff, 0x00, 0xc3]).write(to: file)
        await expectVaultError { _ = try await fixture.store.start() }
        try check(original, at: fixture.catalog, in: fixture)
        XCTAssertEqual(try Data(contentsOf: file), Data([0xff, 0x00, 0xc3]))
        try fixture.write("Repaired", to: source)
        let repaired = try await fixture.store.start()
        XCTAssertEqual(repaired.active?.id, "local-legacy")
        try check("Repaired", at: source, in: fixture)
    }

    func testLabelAndDeepLinkSurviveMigrationAndSubsequentRelaunch() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.write("Original", to: source)
        let store = VaultStore(home: fixture.home, starter: fixture.starter, legacyLabel: " Field Notes \n")
        let loaded = try await store.start()
        XCTAssertEqual(loaded.active?.label, "Field Notes")
        let restarted = try await fixture.store.start()
        let linked = try VaultLinks(restarted.vaults).resolve("field-notes")
        XCTAssertEqual(linked, loaded.active)
        XCTAssertEqual(linked.root.lastPathComponent, "Tolaria Vault")
        try check("Original", at: source, in: fixture)
    }

    func testMissingRegisteredRootCannotInstallStarterAndAnExplicitEmptyCatalogWins() async throws {
        let fixture = try VaultStorageFixture(self)
        try fixture.seed()
        let store = VaultStore(home: fixture.home, starter: fixture.starter, legacyLabel: "Legacy")
        await expectVaultError { _ = try await store.start() }
        for item in [fixture.catalog, "Documents/Local Vaults/getting-started"] {
            XCTAssertFalse(FileManager.default.fileExists(atPath: fixture.home.appendingPathComponent(item).path))
        }
        try fixture.write(empty, to: fixture.catalog)
        try fixture.write("Original", to: source)
        let current = try await store.start()
        XCTAssertTrue(current.vaults.isEmpty)
        try check(empty, at: fixture.catalog, in: fixture)
    }

    func testValidGitSelectionStaysActiveAlongsideLegacyFolder() async throws {
        let fixture = try VaultStorageFixture(self)
        let config = """
        {"vaults":[{"id":"work","label":"Studio","repositoryUrl":"https://github.com/example/work.git"}],
        "activeId":"work"}
        """
        try fixture.write(config, to: fixture.catalog)
        try fixture.write("test", to: "Documents/Git Vaults/work/.git/HEAD")
        try fixture.write("Original", to: source)
        let store = VaultStore(home: fixture.home, starter: fixture.starter, legacyLabel: "  ")
        let current = try await store.start()
        XCTAssertEqual(current.active?.id, "work")
        XCTAssertEqual(current.vaults.map(\.label), ["Tolaria Vault", "Studio"])
    }

    private func check(_ expected: String, at path: String, in fixture: VaultStorageFixture) throws {
        let file = fixture.home.appendingPathComponent(path)
        XCTAssertEqual(try Data(contentsOf: file), Data(expected.utf8))
    }
}
