import Foundation
import XCTest
@testable import TolariaCore

final class CollectionBasesTests: XCTestCase {
    @MainActor
    func testOnlyACompletedReadForTheSameVaultChangesTheExistingPreference() async throws {
        let suite = "CollectionBasesTests." + UUID().uuidString
        let store = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { store.removePersistentDomain(forName: suite) }
        let key = "ff_obsidian_bases"
        XCTAssertFalse(store.bool(forKey: key))
        let rows = try await CollectionBases.load(true, defaults: store, current: { true }, read: { enabled in
            XCTAssertFalse(store.bool(forKey: key))
            return enabled ? ["Books.base"] : []
        })
        XCTAssertEqual(rows, ["Books.base"])
        let reopened = try XCTUnwrap(UserDefaults(suiteName: suite))
        XCTAssertTrue(reopened.bool(forKey: key))
        do {
            try await CollectionBases.load(false, defaults: store, current: { true }, read: { _ in
                throw CocoaError(.fileReadUnknown)
            })
            XCTFail("Unexpected success")
        } catch is CocoaError {}
        XCTAssertTrue(store.bool(forKey: key))
        do {
            try await CollectionBases.load(false, defaults: store, current: { false }, read: { _ in })
            XCTFail("The vault changed during the read")
        } catch is CancellationError {}
        XCTAssertTrue(store.bool(forKey: key))
        try await CollectionBases.load(false, defaults: store, current: { true }, read: { _ in })
        XCTAssertFalse(store.bool(forKey: key))
    }
}
