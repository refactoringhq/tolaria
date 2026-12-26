import XCTest
@testable import TolariaCore

final class SyncReconnectTests: XCTestCase {
    let automatic = SyncSchedule(git: true, linked: false, autoGit: true)
    let manual = SyncSchedule(git: true, linked: false, autoGit: false)
    let linked = SyncSchedule(git: false, linked: true, autoGit: false)

    func testOnlyOfflineToOnlineTransitionWakesBackoff() {
        var monitor = SyncReconnect()
        let record = failure(.retry)
        let network = [true, true, false, false, true, true, false, true]
        let retries = network.map { monitor.observe(online: $0, schedule: automatic, record: record) }
        XCTAssertEqual(retries, [false, false, false, false, true, false, false, true])
        XCTAssertTrue(reconnect(linked, record: record))
        XCTAssertFalse(reconnect(manual, record: record))
    }

    func testNonTransportAndResolvedFailuresCannotTriggerWork() {
        for kind in [SyncRecord.Failure.authentication, .conflict, .local] {
            XCTAssertFalse(reconnect(automatic, record: failure(kind)))
        }
        var record = failure(.retry)
        record.status = .pending
        XCTAssertFalse(reconnect(automatic, record: record))
        record.acknowledge(record.pendingRevision, at: Date())
        XCTAssertFalse(reconnect(automatic, record: record))
    }

    private func failure(_ kind: SyncRecord.Failure) -> SyncRecord {
        var record = SyncRecord()
        record.status = .failed
        record.error = kind
        return record
    }

    private func reconnect(_ schedule: SyncSchedule, record: SyncRecord) -> Bool {
        var monitor = SyncReconnect()
        _ = monitor.observe(online: false, schedule: schedule, record: record)
        return monitor.observe(online: true, schedule: schedule, record: record)
    }
}
