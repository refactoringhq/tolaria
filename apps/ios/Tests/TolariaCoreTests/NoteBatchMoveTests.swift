import XCTest
@testable import TolariaCore

final class NoteBatchMoveTests: XCTestCase {
    private let first = Note(path: "Old/A.md", source: "# A\r\n[B](../B.md)\r\n", modified: .distantPast)
    private let second = Note(path: "B.md", source: "[[Old/A|Read]]", modified: .distantPast)
    private var target: ListAdmission { ListAdmission(vault: "desk", notes: [first, second]) }
    private var edit: ListEdit { .moveNotes(NoteBatchMove(target: target, folder: "New")) }

    func testChoicesAllowPartialNoOpsButRejectCaseAndExtensionCollisions() {
        let paths: Set<String> = [first.path, second.path, "New/a.MARKDOWN", "Full/b.MD"]
        let choices = NoteMoveChoices(target: target, occupied: paths)
        XCTAssertTrue(choices.allows(""))
        XCTAssertTrue(choices.allows("Old"))
        XCTAssertFalse(choices.allows("New"))
        XCTAssertFalse(choices.allows("Full"))
        let same = ListAdmission(vault: "desk", notes: [first])
        XCTAssertFalse(NoteMoveChoices(target: same, occupied: paths).allows("Old"))
        let duplicate = Note(path: "Other/a.markdown", source: "Different", modified: .now)
        let conflict = ListAdmission(vault: "desk", notes: [first, duplicate])
        XCTAssertFalse(NoteMoveChoices(target: conflict, occupied: paths).allows("New folder"))
    }

    func testRetryRechecksAllOriginalBytesVaultAndDestination() throws {
        let library = Library(notes: target.notes)
        let stale = first.revised(source: first.source.replacingOccurrences(of: "\r\n", with: "\n"), modified: .now)
        let collision = Note(path: "New/B.markdown", source: "# Taken", modified: .now)
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.replacing(stale)))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library.removing(second)))
        XCTAssertThrowsError(try edit.resolve(in: "other", library: library))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: Library(notes: target.notes + [collision])))
        guard case .submit(.moveNotes(let paths, let folder)) = try edit.resolve(in: "desk", library: library) else {
            return XCTFail("Missing group move")
        }
        XCTAssertEqual(paths, [first.path, second.path])
        XCTAssertEqual(folder, "New")
    }

    func testPlannerRewritesBothEndpointsAndInboundLinksInOneProjection() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save(first.path, first.source)
        try fixture.save(second.path, second.source)
        try fixture.save("New/Index.md", "[A](../Old/A.md)\n")
        let snapshot = try await fixture.disk.snapshot()
        let catalog = try VaultOperationCatalog(snapshot, root: fixture.root, alias: nil)
        let paths = [first.path, second.path, "New/Index.md"]
        let action = VaultOperation.moveNotes(paths: paths, folder: "New")
        let plan = try VaultOperationPlan(action: action, catalog: catalog, record: fixture.home)
        XCTAssertEqual(plan.moved, [first.path: "New/A.md", second.path: "New/B.md"])
        XCTAssertEqual(plan.transfers.count, 2)
        XCTAssertEqual(plan.fileSteps, 3)
        let rewritten = Dictionary(uniqueKeysWithValues: plan.edits.map { ($0.path, $0.after) })
        XCTAssertEqual(rewritten["New/A.md"], Data("# A\r\n[B](B.md)\r\n".utf8))
        XCTAssertEqual(rewritten["New/B.md"], Data("[[New/A|Read]]".utf8))
        XCTAssertEqual(rewritten["New/Index.md"], Data("[A](A.md)\n".utf8))
        XCTAssertEqual(try fixture.bytes(first.path), Data(first.source.utf8))
    }

    func testRecoveredMoveAcknowledgesExactRewritesAndRejectsChangedOrRecreatedFiles() throws {
        let record = UUID()
        let one = Note(path: "New/A.md", source: "# A\r\n[B](B.md)\r\n", modified: .now)
        let two = Note(path: "New/B.md", source: "[[New/A|Read]]", modified: .now)
        let library = Library(notes: [one, two])
        var result = VaultChange(moved: [first.path: one.path, second.path: two.path], deleted: [],
                                 changedPaths: [first.path, second.path, one.path, two.path],
                                 canUndo: true, canRedo: false, completedSubmission: record)
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: record, after: result))
        result.relocationEdits = [VaultRevision(note: first, content: one.source, path: one.path),
                                  VaultRevision(note: second, content: two.source, path: two.path)]
        guard case .finished(let feedback) = try edit.resolve(in: "desk", library: library,
                                                             accepted: record, after: result) else {
            return XCTFail("A completed submission must never be resubmitted")
        }
        XCTAssertEqual(feedback?.key, "mobile.workspace.action.multiple")
        let stale = library.replacing(two.revised(source: "External", modified: .now))
        let recreated = Library(notes: [one, two, first])
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: stale, accepted: record, after: result))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: recreated, accepted: record, after: result))
        XCTAssertThrowsError(try edit.resolve(in: "desk", library: library, accepted: UUID(), after: result))
    }
}
