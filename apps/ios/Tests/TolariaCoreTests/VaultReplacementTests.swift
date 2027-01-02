import XCTest
@testable import TolariaCore

final class VaultReplacementTests: XCTestCase {
    private let friday = VaultReplacementQuery(find: "Friday", replacement: "Sunday")
    private let original = "\u{FEFF}---\r\ntitle: Friday\r\n---\r\n# Friday\nfriday\r\n```\r\nFriday Friday\n```"
    private let updated = "\u{FEFF}---\r\ntitle: Friday\r\n---\r\n# Sunday\nfriday\r\n```\r\nSunday Sunday\n```"

    func testEveryChangedLineIsReviewedAndOneUndoRestoresExactBytes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", original)
        try fixture.save("Notes/B.markdown", "[[Friday|Friday]]\n")
        try fixture.save("C.md", "Friday")
        let review = try await preview(friday, in: fixture)
        let chosen: Set<String> = ["A.md", "Notes/B.markdown"]
        XCTAssertEqual(review.count(in: chosen), 5)
        let first = try XCTUnwrap(review.changes.first { $0.path == "A.md" })
        XCTAssertEqual(first.lines.map(\.before), ["# Friday", "Friday Friday"])
        XCTAssertEqual(first.lines.map(\.after), ["# Sunday", "Sunday Sunday"])
        let result = try await fixture.operations.replace(review, selected: chosen)
        XCTAssertEqual(result.completedSubmission, review.id)
        XCTAssertEqual(result.changedPaths, chosen)
        XCTAssertEqual(try fixture.bytes("A.md"), Data(updated.utf8))
        XCTAssertEqual(try fixture.bytes("Notes/B.markdown"), Data("[[Sunday|Sunday]]\n".utf8))
        XCTAssertEqual(try fixture.bytes("C.md"), Data("Friday".utf8))
        try await fixture.operations.undo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data(original.utf8))
        XCTAssertEqual(try fixture.bytes("Notes/B.markdown"), Data("[[Friday|Friday]]\n".utf8))
        try await fixture.operations.redo()
        XCTAssertEqual(try fixture.bytes("A.md"), Data(updated.utf8))
    }

    func testCanonicalEquivalentsAndReplacementMetacharactersAreLiteral() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let text = "Café · Cafe\u{301} · CAFÉ · Café"
        try fixture.save("A.md", text)
        let query = VaultReplacementQuery(find: "Café", replacement: "$1\\")
        let review = try await preview(query, in: fixture)
        XCTAssertEqual(review.count(in: ["A.md"]), 2)
        _ = try await fixture.operations.replace(review, selected: ["A.md"])
        XCTAssertEqual(try fixture.bytes("A.md"), Data("$1\\ · Cafe\u{301} · CAFÉ · $1\\".utf8))
    }

    func testArchiveRestrictionsAndSearchFiltersApplyBeforeReviewWithoutResultCap() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        for index in 0..<24 { try fixture.save("\(index).md", "Friday") }
        try fixture.save("Friday.md", "No matches")
        try fixture.save("Past.md", "---\n_archived: true\n---\nFriday")
        try fixture.save("Broken.md", "---\ntitle: Friday\n")
        try fixture.save("Only property.md", "---\ntitle: Friday\n---\nBody")
        try fixture.save("Budget.md", "---\n_display: sheet\n---\nFriday")
        let all = try await preview(friday, in: fixture)
        XCTAssertEqual(all.changes.count, 24)
        var query = friday
        query.within = ["16.md", "Past.md"]
        let filtered = try await preview(query, in: fixture)
        XCTAssertEqual(filtered.changes.map(\.path), ["16.md"])
        query.archived = true
        let archive = try await preview(query, in: fixture)
        XCTAssertEqual(archive.changes.map(\.path), ["Past.md"])
    }

    func testChangedMemberRefusesEntireBatchAndEmptyOrUnknownSelectionNeverPublishes() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Friday")
        try fixture.save("B.md", "Friday")
        let review = try await preview(friday, in: fixture)
        try fixture.save("B.md", "Friday external")
        for paths: Set<String> in [[], ["A.md", "Missing.md"], ["A.md", "B.md"]] {
            do {
                _ = try await fixture.operations.replace(review, selected: paths)
                XCTFail("Unreviewed or stale edit published")
            } catch {
                XCTAssertFalse(error is InterruptedSubmission)
            }
        }
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Friday".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("Friday external".utf8))
    }

    func testDeletingLiteralTextAndRejectingAmbiguousBoundaries() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "aaab\r\naaa")
        let review = try await preview(.init(find: "aa", replacement: ""), in: fixture)
        XCTAssertEqual(review.changes.first?.lines.map(\.after), ["ab", "a"])
        let note = Note(path: "A.md", source: "Friday\nsecret: value\n---", modified: .distantPast)
        for text in ["---", "\n", "Friday", "\0"] {
            let query = VaultReplacementQuery(find: "Friday", replacement: text)
            XCTAssertThrowsError(try query.review([note], root: fixture.root))
        }
        XCTAssertThrowsError(try VaultReplacementQuery(find: "", replacement: "x").review([note], root: fixture.root))
    }

    func testReviewLimitsFailClosedRatherThanShowingAnIncompleteSubset() throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        let notes = (0...100).map { Note(path: "\($0).md", source: "Friday", modified: .distantPast) }
        for note in notes { try fixture.save(note.path, note.source) }
        XCTAssertThrowsError(try friday.review(notes, root: fixture.root)) { error in
            guard case VaultReplacement.Failure.limit = error else { return XCTFail("Expected review limit") }
        }
        let huge = Note(path: "A.md", source: String(repeating: "Friday\n", count: 10_000), modified: .distantPast)
        XCTAssertThrowsError(try friday.review([huge], root: fixture.root))
    }

    func testTypeDefinitionsStayOutsideBodyReplacement() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "---\ntype: type\n---\nFriday")
        try fixture.save("B.md", "---\ntype: TYPE\n---\nFriday")
        let review = try await preview(friday, in: fixture)
        XCTAssertTrue(review.changes.isEmpty)
    }

    func testOnlyCompleteCharactersCanBeReplaced() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "e\u{301} e 👩‍💻 👩")
        try fixture.save("B.md", "e\u{301} 👩‍💻")
        for (find, expected) in [("e", "e\u{301}  👩‍💻 👩"), ("👩", "e\u{301} e 👩‍💻 ")] {
            let query = VaultReplacementQuery(find: find, replacement: "")
            let review = try await preview(query, in: fixture)
            XCTAssertEqual(review.changes.map(\.path), ["A.md"])
            XCTAssertEqual(review.count(in: ["A.md"]), 1)
            XCTAssertEqual(review.changes.first?.revision.after, Data(expected.utf8))
        }
    }

    func testUnindexedParentRefusesTheWholeSelection() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Friday")
        try fixture.save("node_modules/B.md", "Friday")
        let notes = ["A.md", "node_modules/B.md"].map { Note(path: $0, source: "Friday", modified: .distantPast) }
        let review = try friday.review(notes, root: fixture.root)
        do {
            _ = try await fixture.operations.replace(review, selected: Set(notes.map(\.path)))
            XCTFail("Published to an unindexed folder")
        } catch {
            XCTAssertFalse(error is InterruptedSubmission)
        }
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Friday".utf8))
        XCTAssertEqual(try fixture.bytes("node_modules/B.md"), Data("Friday".utf8))
    }

    func testReplacingAReviewedFileWithIdenticalBytesInvalidatesTheBatch() async throws {
        let fixture = try OperationFixture()
        defer { try? fixture.close() }
        try fixture.save("A.md", "Friday")
        try fixture.save("B.md", "Friday")
        let review = try await preview(friday, in: fixture)
        let path = fixture.root.appendingPathComponent("B.md")
        try FileManager.default.moveItem(at: path, to: fixture.root.appendingPathComponent("Previous.md"))
        try fixture.save("B.md", "Friday")
        do {
            _ = try await fixture.operations.replace(review, selected: ["A.md", "B.md"])
            XCTFail("Editing the replacement file was never approved")
        } catch {
            XCTAssertFalse(error is InterruptedSubmission)
        }
        let state = try await fixture.operations.recover()
        XCTAssertFalse(state.canUndo)
        XCTAssertEqual(try fixture.bytes("A.md"), Data("Friday".utf8))
        XCTAssertEqual(try fixture.bytes("B.md"), Data("Friday".utf8))
    }

    private func preview(
        _ query: VaultReplacementQuery, in fixture: OperationFixture
    ) async throws -> VaultReplacement {
        let snapshot = try await fixture.disk.snapshot()
        let notes = snapshot.files.compactMap { file in
            file.source.map { Note(path: file.path, source: $0, modified: file.modified) }
        }
        return try query.review(notes, root: fixture.root)
    }
}
