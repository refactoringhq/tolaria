import XCTest
@testable import TolariaCore

final class LocalVersionChainTests: XCTestCase {
    private let path = "Work/June.md"
    private let directory = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    private var file: URL { directory.appending(path: path) }

    override func setUpWithError() throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data().write(to: file)
    }

    override func tearDownWithError() throws {
        if FileManager.default.fileExists(atPath: directory.path) { try FileManager.default.removeItem(at: directory) }
    }

    func testInterleavedSavesReturnOnlyLinkedMarkdownIncludingBOM() throws {
        let earlier = "\u{FEFF}---\r\nstatus: ready\r\n---\r\n# June"
        let first = try save([edit(earlier, "Middle")])
        let unrelated = try save([edit("Other", "Latest", file: "June.md")])
        let last = try save([edit("Middle", "Latest")])
        let result = try versions([first, unrelated, last])
        XCTAssertEqual(result.map(\.id), [last, first])
        XCTAssertEqual(result.map { Data($0.source.utf8) }, [Data("Middle".utf8), Data(earlier.utf8)])
    }

    func testMatchingLegacyDraftAndNonDraftBatchAreIncomplete() throws {
        var old = VaultOperationPlan()
        old.edits = [edit("Secret", "Latest")]
        let legacy = try write(JSONEncoder().encode(old))
        let batch = try save([edit("Middle", "Latest"), edit("Hidden", "Latest", file: "Else.md")])
        for id in [legacy, batch] {
            let result = try history([id])
            XCTAssertTrue(result.versions.isEmpty)
            XCTAssertTrue(result.partial)
        }
    }

    func testAggregateByteBudgetDoesNotDiscardTheReadablePrefix() throws {
        let padding = String(repeating: "x", count: 800_000)
        let unrelated = try (0..<8).map { try save([edit(padding, "Other", file: "Other\($0).md")]) }
        let latest = try save([edit("Earlier", "Latest")])
        let result = try history(unrelated + [latest])
        XCTAssertEqual(result.versions.map(\.source), ["Earlier"])
        XCTAssertTrue(result.partial)
    }

    func testByteGapAndCaseAliasAreBoundariesEvenWithAnOlderMatchingRecord() throws {
        let old = try save([edit("Private", "Café")])
        let gap = try save([edit("Secret", "Cafe\u{301}")])
        let alias = try save([edit("Hidden", "Café", file: "work/June.md")])
        let last = try save([edit("Café", "Latest")])
        XCTAssertEqual(try versions([old, gap, last]).map(\.id), [last])
        XCTAssertEqual(try versions([old, alias, last]).map(\.id), [last])
    }

    func testStopsAtRecreationOrRenamingOfAParentFolder() throws {
        let old = try save([edit("Hidden", "Latest")])
        var creation = VaultOperationPlan()
        creation.created = [path]
        var move = VaultOperationPlan()
        move.moved = ["Work": "Other"]
        var removal = VaultOperationPlan()
        removal.deleted = ["Work"]
        for boundary in [creation, move, removal] {
            XCTAssertTrue(try versions([old, write(JSONEncoder().encode(boundary))]).isEmpty)
        }
    }

    func testRejectsAmbiguousOrCorruptRecordsAndNeverSkipsAcrossAnOversizedOne() throws {
        let old = try save([edit("Private", "Latest")])
        let ambiguous = try save([edit("One", "Latest"), edit("Two", "Latest")])
        XCTAssertThrowsError(try versions([ambiguous]))
        let malformed = try write(Data("broken".utf8))
        XCTAssertThrowsError(try versions([malformed]))
        let oversized = try write(Data(repeating: 0, count: 2_097_153))
        let result = try history([old, oversized])
        XCTAssertTrue(result.versions.isEmpty)
        XCTAssertTrue(result.partial)
    }

    func testRefusesARecordRedirectedOutsideTheJournal() throws {
        let target = try save([edit("Private", "Latest")])
        let alias = UUID()
        try FileManager.default.createSymbolicLink(at: directory.appending(path: alias.uuidString),
                                                   withDestinationURL: directory.appending(path: target.uuidString))
        XCTAssertThrowsError(try versions([alias]))
    }

    func testStopsAfterTwentyPreviousVersionsWithoutOpeningOlderRecords() throws {
        var ids = [UUID()]
        for index in 0..<20 {
            let next = index == 19 ? "Latest" : String(index + 1)
            ids.append(try save([edit(String(index), next)]))
        }
        let result = try history(ids)
        XCTAssertEqual(result.versions.map(\.source), (0..<20).reversed().map(String.init))
        XCTAssertTrue(result.partial)
    }

    func testRejectsInterruptedDraftAndDuplicateIDsInTheAppliedStack() throws {
        let id = UUID().uuidString
        let settled: [String: Any] = ["version": 1, "undo": [id], "redo": []]
        var draft = settled
        draft["draft"] = UUID().uuidString
        var duplicate = settled
        duplicate["redo"] = [id]
        for invalid in [draft, duplicate] {
            let data = try JSONSerialization.data(withJSONObject: invalid)
            XCTAssertThrowsError(try VaultOperationHistory.settledUndoIDs(in: data))
        }
    }

    private func versions(_ ids: [UUID]) throws -> [LocalNoteVersion] {
        try history(ids).versions
    }

    private func history(_ ids: [UUID]) throws -> LocalNoteHistory {
        let current = try XCTUnwrap(LocalVersionIdentity(file))
        return try LocalVersionChain(path: path, source: Data("Latest".utf8), identity: current)
            .previous(in: directory, undo: ids)
    }

    private func edit(_ before: String, _ after: String, file: String? = nil) -> VaultRevision {
        VaultRevision(literal: VaultRevisionRequest(path: file ?? path, before: before, after: after))
    }

    private func save(_ edits: [VaultRevision]) throws -> UUID {
        var plan = VaultOperationPlan()
        plan.edits = edits
        let id = try write(JSONEncoder().encode(plan))
        if let edit = edits.first, edit.path == path {
            let capture = LocalVersionCapture(root: directory, path: path)
            let after = try XCTUnwrap(capture.observe(file))
            try edit.after.write(to: file, options: .atomic)
            after()
            capture.publish(record: id, in: directory)
        }
        return id
    }

    private func write(_ data: Data) throws -> UUID {
        let id = UUID()
        let record = directory.appending(path: id.uuidString)
        try FileManager.default.createDirectory(at: record, withIntermediateDirectories: true)
        try data.write(to: record.appending(path: "plan.json"))
        return id
    }
}
