import XCTest
@testable import TolariaCore

@MainActor
final class QuickFindHistoryTests: XCTestCase {
    private let note = Note(path: "Plan.md", source: "# Plan", modified: .distantPast)
    private let receipt = "Receipts/Travel.pdf"

    func testOnlyTheChoiceSurvivesRelaunch() async throws {
        let suite = UUID().uuidString
        let settings = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { settings.removePersistentDomain(forName: suite) }
        let library = Library(notes: [note], assets: [receipt])
        let history = QuickFindHistory(defaults: settings)
        XCTAssertTrue(history.enabled)
        history.finish(history.begin("  Draft  "), path: note.path)
        history.finish(history.begin("travel"), path: receipt)
        XCTAssertEqual(history.queries(in: library), ["travel", "Draft"])
        XCTAssertEqual(history.destinations(in: library).map(\.path), [receipt, note.path])
        XCTAssertTrue(settings.persistentDomain(forName: suite)?.isEmpty ?? true)
        XCTAssertFalse(QuickFindHistory(defaults: settings).canClear)
        history.setEnabled(false)
        XCTAssertFalse(QuickFindHistory(defaults: settings).enabled)
        let values = try XCTUnwrap(settings.persistentDomain(forName: suite))
        XCTAssertEqual(values.count, 1)
        XCTAssertEqual(values.values.first as? Bool, false)
    }

    func testOptOutAndReenableForgetBothPriorAndInFlightSelections() async throws {
        let suite = UUID().uuidString
        let settings = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { settings.removePersistentDomain(forName: suite) }
        let history = QuickFindHistory(defaults: settings)
        let library = Library(notes: [note], assets: [receipt])
        history.finish(history.begin("plan"), path: note.path)
        let prior = history.begin("travel")
        history.setEnabled(false)
        XCTAssertFalse(history.canClear)
        let disabled = history.begin("private")
        XCTAssertFalse(history.canClear)
        history.setEnabled(true)
        history.finish(prior, path: receipt)
        history.finish(disabled, path: note.path)
        XCTAssertTrue(history.queries(in: library).isEmpty)
        XCTAssertTrue(history.destinations(in: library).isEmpty)
        XCTAssertTrue(QuickFindHistory(defaults: settings).enabled)
        history.finish(history.begin("next"), path: receipt)
        XCTAssertEqual(history.queries(in: library), ["next"])
        XCTAssertEqual(history.destinations(in: library).map(\.path), [receipt])
    }

    func testClearOrVaultSwitchInvalidatesQueuedAndRetriedReadsEvenAtTheSamePath() async throws {
        let settings = try XCTUnwrap(UserDefaults(suiteName: UUID().uuidString))
        let history = QuickFindHistory(defaults: settings)
        let library = Library(notes: [note], assets: [receipt])
        history.finish(history.begin("receipt"), path: receipt)
        let retry = ReadRetry(vault: "Work", path: note.path, backward: nil, visit: history.begin("sensitive"))
        XCTAssertTrue(history.canClear)
        history.clear()
        retry.resume(in: NavigationHistory(), open: { history.finish($0, path: note.path) },
                     travel: { _ in XCTFail("Unexpected navigation") })
        XCTAssertFalse(history.canClear)
        XCTAssertTrue(history.enabled)
        XCTAssertTrue(history.queries(in: library).isEmpty)
        XCTAssertTrue(history.destinations(in: library).isEmpty)
        let old = history.begin("superseded")
        let current = history.begin("new")
        history.finish(old, path: receipt)
        history.finish(current, path: note.path)
        XCTAssertEqual(history.queries(in: library), ["new"])
        XCTAssertEqual(history.destinations(in: library).map(\.path), [note.path])
    }

    func testMissingAndArchivedItemsNeverBecomeRestingSuggestions() async throws {
        let settings = try XCTUnwrap(UserDefaults(suiteName: UUID().uuidString))
        let history = QuickFindHistory(defaults: settings)
        let archived = note.revised(source: "---\n_archived: true\n---\n# Plan", modified: .distantFuture)
        let other = Note(path: "Other.md", source: "# Other", modified: .distantPast)
        let library = Library(notes: [archived, other])
        history.finish(history.begin("lost"), path: receipt)
        history.finish(history.begin("plan"), path: note.path)
        history.finish(history.begin("archive", eligible: false), path: other.path)
        history.finish(history.begin("removed"), path: nil)
        XCTAssertTrue(history.queries(in: library).isEmpty)
        XCTAssertTrue(history.destinations(in: library).isEmpty)
        history.clear()
        XCTAssertEqual(history.destinations(in: library, archived: true).map(\.path), [archived.path])
        XCTAssertEqual(history.destinations(in: library, within: [other.path]).map(\.path), [other.path])
    }
}
