import XCTest
@testable import TolariaCore

final class PDFTextSearchTests: XCTestCase {
    func testFindStartsOnTheFollowingPageAndStopsAfterTheFirstMatch() throws {
        let search = try XCTUnwrap(PDFTextSearch(query: "lake", from: 0))
        var visited: [Int] = []
        let result = search.next(pageCount: 3) { page in
            visited.append(page)
            return "🌊 LAKE map"
        }
        XCTAssertEqual(visited, [1])
        XCTAssertEqual(result?.page, 1)
        XCTAssertEqual(result?.range, NSRange(location: 3, length: 4))
    }

    func testNextAdvancesThroughOnePageThenWrapsAcrossTextlessPages() throws {
        let pages = ["Lake at dawn", nil, "Lake café\nLAKE"]
        var hit: PDFTextSearch.Hit?
        var page = 0
        for expected in [2, 2, 0, 2] {
            let search = try XCTUnwrap(PDFTextSearch(query: "Lake", from: page, after: hit))
            let next = try XCTUnwrap(search.next(pageCount: pages.count) { pages[$0] })
            XCTAssertEqual(next.page, expected)
            XCTAssertNotEqual(hit, next)
            hit = next
            page = next.page
        }
        XCTAssertEqual(hit?.range, NSRange(location: 0, length: 4))
    }

    func testSinglePageWrapsAndTreatsPunctuationLiterally() throws {
        let search = try XCTUnwrap(PDFTextSearch(query: "  [A]+  ", from: 0))
        let hit = try XCTUnwrap(search.next(pageCount: 1) { _ in "AAA [a]+" })
        XCTAssertEqual(hit.range, NSRange(location: 4, length: 4))
        let repeated = try XCTUnwrap(PDFTextSearch(query: "[a]+", from: 0, after: hit))
        XCTAssertEqual(repeated.next(pageCount: 1) { _ in "AAA [a]+" }, hit)
    }

    func testMissingTextStopsAfterOnePassAndInvalidPagesAreNeverRead() throws {
        XCTAssertNil(PDFTextSearch(query: " \n ", from: 0))
        let search = try XCTUnwrap(PDFTextSearch(query: "Trail", from: 2))
        var visited: [Int] = []
        XCTAssertNil(search.next(pageCount: 4) { visited.append($0); return nil })
        XCTAssertEqual(visited, [3, 0, 1, 2])
        XCTAssertNil(search.next(pageCount: 2) { _ in XCTFail("Stale page"); return nil })
        XCTAssertNil(search.next(pageCount: 0) { _ in XCTFail("Empty document"); return nil })
    }

    func testCancellationStopsBeforeReadingAnotherPage() throws {
        let search = try XCTUnwrap(PDFTextSearch(query: "trail", from: 0))
        var visited: [Int] = []
        XCTAssertThrowsError(try search.next(pageCount: 1_000) { page in
            visited.append(page)
            throw CancellationError()
        }) { XCTAssertTrue($0 is CancellationError) }
        XCTAssertEqual(visited, [1])
    }
}
