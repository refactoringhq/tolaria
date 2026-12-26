import XCTest
@testable import TolariaCore

final class IgnoredLedgerTests: XCTestCase {
    let photo = "attachments/Photo.jpg"

    func testOnlyTrackedChangesAreAcknowledgedAndNewerEditsStayPending() throws {
        var record = SyncRecord()
        record.mark(["Note.md", photo])
        let first = record.pendingRevision
        record.mark(["Note.md"])
        record.acknowledge(first, at: Date(), excluding: [photo])
        XCTAssertTrue(record.pending("Note.md"))
        XCTAssertFalse(record.pending(photo))
        XCTAssertEqual(record.localOnlyPaths, [photo])
        XCTAssertEqual(record.status, .pending)
        record.acknowledge(record.pendingRevision, at: Date(), excluding: [photo])
        XCTAssertFalse(record.pending("Note.md"))
        XCTAssertEqual(record.status, .local)
        let data = try JSONEncoder().encode(record)
        XCTAssertEqual(try JSONDecoder().decode(SyncRecord.self, from: data), record)
    }

    func testUnignoredOrRemovedFileClearsWarningOnNextConfirmedSync() {
        var record = SyncRecord()
        record.mark(["Note.md", photo])
        record.acknowledge(record.pendingRevision, at: Date(), excluding: [photo])
        XCTAssertEqual(record.status, .local)
        record.mark([photo])
        XCTAssertEqual(record.status, .pending)
        record.acknowledge(record.pendingRevision, at: Date(), excluding: [])
        XCTAssertTrue(record.localOnlyPaths.isEmpty)
        XCTAssertEqual(record.status, .synced)
    }

    func testCommitOnlySeparatesExcludedPathsWithoutAcknowledgingTrackedChanges() {
        var record = SyncRecord()
        record.mark(["Note.md", photo])
        let revision = record.pendingRevision
        record.mark(["later.md"])
        record.classifyLocalFiles([photo, "later.md"], through: revision)
        XCTAssertTrue(record.pending("Note.md"))
        XCTAssertTrue(record.pending("later.md"))
        XCTAssertFalse(record.pending(photo))
        XCTAssertEqual(record.localOnlyPaths, [photo])
        XCTAssertNil(record.lastSuccess)
    }

    func testMalformedLocalPathIsRejectedAndLegacyHistoryStillLoads() throws {
        let invalid = Data("""
        {"status":"synced","lastSuccessAt":1000,"lastCommitId":null,"phase":null,"error":null,
         "localOnlyPaths":["../outside"]}
        """.utf8)
        XCTAssertThrowsError(try JSONDecoder().decode(SyncRecord.self, from: invalid))
        let legacy = Data("""
        {"status":"synced","lastSuccessAt":1000,"lastCommitId":null,"phase":null,"error":null}
        """.utf8)
        let record = try JSONDecoder().decode(SyncRecord.self, from: legacy)
        XCTAssertTrue(record.localOnlyPaths.isEmpty)
        XCTAssertEqual(record.status, .synced)
    }

    func testExcludedAttachmentSurvivesHistoryRestoreAndUnrelatedSync() throws {
        let bytes = Data("""
        {"status":"local","lastSuccessAt":1000,"lastCommitId":null,"phase":null,"error":null,
         "pendingRevision":2,"pendingPaths":[{"path":"Note.md","revision":2}],
         "localOnlyPaths":["attachments/Photo.jpg"]}
        """.utf8)
        var record = try JSONDecoder().decode(SyncRecord.self, from: bytes)
        record.acknowledge(2, at: Date(timeIntervalSince1970: 6))
        XCTAssertEqual(record.status, .local)
        XCTAssertFalse(record.pending("Note.md"))
        let data = try JSONEncoder().encode(record)
        let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        XCTAssertEqual(object?["localOnlyPaths"] as? [String], ["attachments/Photo.jpg"])
    }
}
