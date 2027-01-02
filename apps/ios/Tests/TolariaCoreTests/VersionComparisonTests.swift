import XCTest
@testable import TolariaCore

final class VersionComparisonTests: XCTestCase {
    func testUnchangedVersionsNeedNoRows() throws {
        for value in ["", "\n", "# Trip\r\n\r\n🌊"] {
            let comparison = try XCTUnwrap(VersionComparison(previous: value, current: value))
            XCTAssertTrue(comparison.rows.isEmpty)
        }
    }

    func testReplacementsKeepContextAndNumberEachSideFromOne() throws {
        let rows = try compare("# Trip\nLake\nTrail\nCamp", "# Trip\nRidge\nCamp")
        XCTAssertEqual(rows.map(\.kind), [.context, .removed, .removed, .added, .context])
        XCTAssertEqual(rows.map(\.line), [1, 2, 3, 2, 3])
        XCTAssertEqual(rows.map(\.text), ["# Trip", "Lake", "Trail", "Ridge", "Camp"])
    }

    func testAddingOrRemovingAnEntireFileKeepsBlankLinesWithoutAPhantomLastLine() throws {
        let source = "\n🌲\r\n\n"
        let added = try compare("", source)
        XCTAssertEqual(added.map(\.kind), [.added, .added, .added])
        XCTAssertEqual(added.map(\.text), ["", "🌲", ""])
        let removed = try compare(source, "")
        XCTAssertEqual(removed.map(\.kind), [.removed, .removed, .removed])
        XCTAssertEqual(removed.map(\.line), [1, 2, 3])
    }

    func testLineEndingsAndFinalNewlineCountAsEdits() throws {
        let rows = try compare("a\r\nb\rc\n", "a\nb\rc")
        XCTAssertEqual(rows.map(\.kind), [.removed, .added, .context, .removed, .added])
        XCTAssertEqual(rows.map(\.ending), ["\r\n", "\n", "\r", "\n", ""])
        XCTAssertEqual(rows.map(\.text), ["a", "a", "b", "c", "c"])
    }

    func testCanonicalEquivalenceCannotHideChangedUTF8() throws {
        let rows = try compare("👩🏾‍💻\nCaf\u{e9}\n", "👩🏾‍💻\nCafe\u{301}\n")
        XCTAssertEqual(rows.map(\.kind), [.context, .removed, .added])
    }

    func testRepeatedLinesKeepIndependentIdentitiesAndMinimalEdits() throws {
        let rows = try compare("a\na\nb\na\na\n", "a\na\na\nc\na\n")
        XCTAssertEqual(rows.filter { $0.kind == .removed }.map(\.text), ["b"])
        XCTAssertEqual(rows.filter { $0.kind == .added }.map(\.text), ["c"])
    }

    func testSmallChangeInLongNoteFitsWithinComparisonBudget() throws {
        let context = String(repeating: "unchanged\n", count: 800)
        let rows = try compare(context + "old\n" + context, context + "new\n" + context)
        XCTAssertEqual(rows.filter { $0.kind != .context }.map(\.line), [801, 801])
    }

    func testOversizedFilesLineCountsAndRewritesRequestTheFallback() {
        XCTAssertNil(VersionComparison(previous: "", current: String(repeating: "🌊", count: 100_000)))
        XCTAssertNil(VersionComparison(previous: String(repeating: "\n", count: 10_000), current: ""))
        let old = String(repeating: "old\n", count: 700)
        let new = String(repeating: "new\n", count: 700)
        XCTAssertNil(VersionComparison(previous: old, current: new))
    }

    func testLargeRewriteOfNearlyIdenticalLinesStillHonorsTheChangedRowLimit() {
        let line = String(repeating: "a", count: 650)
        let old = String(repeating: line + "b\n", count: 384)
        let new = String(repeating: line + "c\n", count: 384)
        XCTAssertNil(VersionComparison(previous: old, current: new))
    }

    private func compare(_ previous: String, _ current: String) throws -> [VersionComparison.Row] {
        let rows = try XCTUnwrap(VersionComparison(previous: previous, current: current)).rows
        let before = rows.filter { $0.kind != .added }.map { $0.text + $0.ending }.joined()
        let after = rows.filter { $0.kind != .removed }.map { $0.text + $0.ending }.joined()
        XCTAssertTrue(before.utf8.elementsEqual(previous.utf8))
        XCTAssertTrue(after.utf8.elementsEqual(current.utf8))
        XCTAssertEqual(Set(rows.map(\.id)).count, rows.count)
        return rows
    }
}
