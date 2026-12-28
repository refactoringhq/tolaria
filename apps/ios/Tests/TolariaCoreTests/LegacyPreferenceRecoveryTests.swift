import XCTest
@testable import TolariaCore

final class LegacyPreferenceRecoveryTests: XCTestCase {
    private let config = "Documents/.tolaria-mobile-config/"
    private let legacy = "vault-a2ux4o.json"
    private let data = """
    { "inbox":{"noteListProperties":["topic","stage"]}, "defaultNoteWidth":"wide",
      "future":{"exact":12345678901234567890123,"emoji":"🪴"} }
    """
    private let other = #"{"allNotes":{"fileVisibility":{"images":true}}}"#

    func testUnpreparedMoveRequiresAChoiceAndUsesUndoWithoutChangingOriginal() async throws {
        let start = try fixture()
        let store = storage(start)
        let prior = try store.read()
        XCTAssertNil(prior.bytes)
        let choices = try store.legacyChoices()
        XCTAssertEqual(choices.count, 1)
        let choice = try XCTUnwrap(choices.first)
        XCTAssertEqual(choice.preferences.fields(for: .inbox), ["topic", "stage"])
        XCTAssertNil(try store.read().bytes)
        let updated = try store.copying(choice, into: prior)
        let operations = VaultOperations(root: store.root, home: start.home)
        _ = try await operations.customize(from: prior, to: updated)
        XCTAssertEqual(try store.read().bytes, Data(data.utf8))
        XCTAssertTrue(try store.legacyChoices().isEmpty)
        _ = try await operations.undo()
        XCTAssertNil(try store.read().bytes)
        XCTAssertEqual(try store.legacyChoices().count, 1)
        _ = try await operations.redo()
        XCTAssertEqual(try store.read().bytes, Data(data.utf8))
        XCTAssertEqual(try Data(contentsOf: start.home.appending(path: config + legacy)), Data(data.utf8))
        XCTAssertEqual(TelemetryEvent.preferencesRecovered.values, [:])
    }

    func testRechecksSourceDestinationAndActiveVaultBeforeAccepting() throws {
        let start = try fixture()
        let store = storage(start)
        let prior = try store.read()
        let choice = try XCTUnwrap(store.legacyChoices().first)
        try start.write(other, to: config + legacy)
        XCTAssertThrowsError(try store.copying(choice, into: prior))
        try start.write(data, to: config + legacy)
        let alternate = storage(start, "work")
        XCTAssertTrue(try alternate.legacyChoices().isEmpty)
        XCTAssertThrowsError(try alternate.copying(choice, into: alternate.read()))
        XCTAssertThrowsError(try store.copying(choice, into: alternate.read()))
        let saved = try store.save(defaultNoteWidth: .normal, replacing: prior)
        XCTAssertThrowsError(try store.copying(choice, into: prior))
        XCTAssertThrowsError(try store.copying(choice, into: saved))
        XCTAssertEqual(try store.read().defaultNoteWidth, .normal)
    }

    func testExcludesOtherVaultsReceiptsDuplicatesAndUnsafeFiles() throws {
        let start = try fixture()
        let store = storage(start)
        let another = storage(start, "work")
        let foreign = VaultListStore.filename(another.root.absoluteString)
        try start.write(other, to: config + foreign)
        try start.write(data, to: config + "vault-abc.json")
        try start.write("{}", to: config + "vault-xyz.json")
        try start.write("invalid", to: config + "vault-a.json")
        try start.write(other, to: config + "vault-000.json")
        try start.write(other, to: "other.json")
        try FileManager.default.createSymbolicLink(
            at: start.home.appending(path: config + "vault-b.json"),
            withDestinationURL: start.home.appending(path: "other.json")
        )
        XCTAssertEqual(try store.legacyChoices().map(\.preferences.source), [data])
        try start.write(other, to: config + "vault-19zgmd2.json")
        XCTAssertEqual(try store.legacyChoices().count, 2)
        let record = #"{"prefix":3264375947,"roots":[{"id":"travel","relative":"Documents/Git Vaults/travel"}]}"#
        let receipt = config + "list-settings-homes-v1/3264375947.json"
        try start.write(record, to: receipt)
        XCTAssertEqual(try store.legacyChoices().map(\.preferences.source), [data])
        try start.write("{}", to: receipt)
        XCTAssertTrue(try store.legacyChoices().isEmpty)
    }

    private func fixture() throws -> VaultStorageFixture {
        let start = try VaultStorageFixture(self)
        let catalog = """
        {"vaults":[],"localVaults":[{"id":"desk","label":"Desk","directory":"Local Vaults/desk"},
        {"id":"work","label":"Work","directory":"Local Vaults/work"}],"activeLocalId":"desk"}
        """
        try start.write(catalog, to: start.catalog)
        try start.write(data, to: config + legacy)
        try start.write("# Plans", to: "Documents/Local Vaults/desk/Plans.md")
        return start
    }

    private func storage(_ start: VaultStorageFixture, _ name: String = "desk") -> VaultListStore {
        let root = start.home.appendingPathComponent("Documents/Local Vaults/" + name, isDirectory: true)
        return VaultListStore(home: start.home, root: root)
    }
}
