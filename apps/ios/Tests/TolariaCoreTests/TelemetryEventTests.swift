import XCTest
@testable import TolariaCore

final class TelemetryEventTests: XCTestCase {
    func testSuccessfulActionsAndRequestsUseDistinctProductionNames() {
        let successful: [TelemetryEvent] = [
            .noteCreated, .noteDeleted, .vaultOpened, .vaultSwitched, .searchUsed, .commitMade
        ]
        XCTAssertEqual(successful.map(\.name), [
            "note_created", "note_deleted", "vault_opened", "vault_switched", "search_used", "commit_made"
        ])
        XCTAssertTrue(successful.allSatisfy { $0.values.isEmpty })
        XCTAssertEqual(TelemetryEvent.fileDeleted.name, "mobile_file_deleted")
        XCTAssertTrue(TelemetryEvent.fileDeleted.values.isEmpty)
        XCTAssertEqual(TelemetryEvent.git(.commit).name, "mobile_git_operation_requested")
        XCTAssertEqual(TelemetryEvent.git(.commit).values, ["operation": "commit"])
        XCTAssertEqual(TelemetryEvent.folder(.sync).values, ["operation": "sync"])
        XCTAssertEqual(TelemetryEvent.editor(.filename).values, ["tool": "filename"])
        XCTAssertEqual(TelemetryEvent.editor(.relationship).values, ["tool": "relationship"])
        XCTAssertEqual(TelemetryEvent.link(.wikilink).values, ["kind": "wikilink"])
        XCTAssertEqual(TelemetryEvent.task(checked: false).values, ["state": "unchecked"])
        XCTAssertEqual(TelemetryEvent.catalog(.add, kind: .git).values, ["action": "add", "kind": "git"])
        XCTAssertEqual(TelemetryEvent.preview(.pdf, opened: false).name, "file_preview_failed")
        XCTAssertEqual(TelemetryEvent.deepLink(.missingFile).values, ["outcome": "missing_file"])
        XCTAssertEqual(TelemetryEvent.signIn(.failed(.denied)).values, ["outcome": "failed", "failure_kind": "denied"])
    }

    func testRecoveryActionsNeverIncludeNamesOrFilePaths() {
        XCTAssertEqual(TelemetryEvent.vaultRetry.name, "mobile_vault_startup_retried")
        XCTAssertTrue(TelemetryEvent.vaultRetry.values.isEmpty)
        XCTAssertEqual(TelemetryEvent.conflictNotice(.review).name, "mobile_sync_conflict_notice_used")
        XCTAssertEqual(TelemetryEvent.conflictNotice(.review).values, ["action": "review"])
        XCTAssertEqual(TelemetryEvent.conflictNotice(.dismiss).values, ["action": "dismiss"])
    }

    func testAccountFailuresUseOnlyClosedErrorCategories() {
        let cases: [(Error, String)] = [
            (GitHubError.expired, "denied"), (GitHubError.network, "network"),
            (GitHubError.timeout, "timeout"), (GitHubError.request, "unknown"),
            (NSError(domain: "private-name", code: 123), "unknown")
        ]
        for (error, summary) in cases {
            let category = TelemetryEvent.Failure(account: error)
            XCTAssertEqual(category.rawValue, summary)
        }
    }

    func testCloningUsesDurationsAndErrorBucketsOnly() {
        let failure = TelemetryEvent.clone(.failed(.network, .packDownload), duration: .seconds30To120)
        XCTAssertEqual(failure.name, "mobile_git_clone_completed")
        XCTAssertEqual(failure.values, [
            "outcome": "failed", "duration_bucket": "30-120s", "failure_kind": "network",
            "failure_phase": "pack-download", "error_code": "clonePackDownloadFailed"
        ])
        XCTAssertEqual(TelemetryEvent.clone(.success, duration: .seconds10To30).values, [
            "outcome": "success", "duration_bucket": "10-30s"
        ])
        XCTAssertEqual(TelemetryEvent.clone(.cancelled, duration: .under10s).values, [
            "outcome": "cancelled", "duration_bucket": "<10s"
        ])
    }

    func testSettingsInstrumentationHasNoConsentOrScaleValues() {
        var settings = MobileSettings()
        settings.analytics = true
        settings.crashReporting = true
        let baseline = MobileSettings()
        XCTAssertTrue(TelemetryEvent.changes(from: baseline, to: settings).isEmpty)
        settings.theme = .dark
        settings.uiScale = 1.37
        settings.autoGit = true
        let events = TelemetryEvent.changes(from: baseline, to: settings)
        XCTAssertEqual(events.map(\.name), [
            "theme_mode_changed", "mobile_setting_changed", "mobile_setting_changed", "mobile_setting_changed"
        ])
        XCTAssertEqual(events.map(\.values), [["mode": "dark"], ["setting": "theme"],
                                             ["setting": "uiScale"], ["setting": "autoGit"]])
    }
}
