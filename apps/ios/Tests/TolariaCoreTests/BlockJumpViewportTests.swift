import XCTest
@testable import TolariaCore

final class BlockJumpViewportTests: XCTestCase {
    private let bounds = CGRect(x: 0, y: 120, width: 390, height: 600)
    private let block = CGRect(x: 20, y: 900, width: 320, height: 60)

    func testCenterOfVisibleAreaAccountsForInsetsAndOverlappingKeyboardOnce() throws {
        let keyboard = CGRect(x: 0, y: 520, width: 390, height: 300)
        let view = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 1800, top: 20, bottom: 80,
                                                   keyboard: keyboard))
        XCTAssertEqual(view.offset(for: block), 720)
        let inset = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 1800, top: 20, bottom: 200))
        XCTAssertEqual(inset.offset(for: block), view.offset(for: block))
    }

    func testKeyboardOutsideThisColumnDoesNotMoveTheDestination() throws {
        let keyboard = CGRect(x: 412, y: 520, width: 390, height: 300)
        let view = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 1800, top: 20, bottom: 80,
                                                   keyboard: keyboard))
        XCTAssertEqual(view.offset(for: block), 660)
        let resized = try XCTUnwrap(BlockJumpViewport(bounds: CGRect(x: 0, y: 0, width: 320, height: 400),
                                                      contentHeight: 1800, top: 20, bottom: 80))
        XCTAssertEqual(resized.offset(for: block), 760)
    }

    func testStartEndAndShortDocumentsNeverOverscroll() throws {
        let view = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 1000, top: 20, bottom: 30))
        XCTAssertEqual(view.offset(for: block.offsetBy(dx: 0, dy: -900)), -20)
        XCTAssertEqual(view.offset(for: block), 430)
        let short = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 110, top: 20, bottom: 30))
        XCTAssertEqual(short.offset(for: block), -20)
        XCTAssertNil(BlockJumpViewport(bounds: bounds, contentHeight: 110, top: 100, bottom: 500))
    }

    func testZeroHeightKeyboardGuideAndAnAdjacentColumnDoNotObscureTheNote() throws {
        let empty = CGRect(x: 0, y: bounds.minY, width: bounds.width, height: 0)
        let adjacent = CGRect(x: bounds.maxX, y: 460, width: 350, height: 300)
        for guide in [empty, adjacent] {
            let view = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 1800, top: 20,
                                                       bottom: 80, keyboard: guide))
            XCTAssertEqual(view.offset(for: block), 660)
        }
    }

    func testASectionTallerThanTheWindowLeavesItsOpeningCaretVisible() throws {
        let view = try XCTUnwrap(BlockJumpViewport(bounds: bounds, contentHeight: 4000, top: 20, bottom: 30))
        let long = CGRect(x: 20, y: 900, width: 340, height: 1900)
        let opening = long.minY - view.offset(for: long) - 20
        XCTAssertGreaterThanOrEqual(opening, 0)
        XCTAssertLessThanOrEqual(opening, 20)
    }

    func testBlockExtentEndsBeforeTheNextBlockAndKeepsSourceOffsets() {
        let prefix = "# 🌲\r\n"
        let table = "| A | B |\r\n| --- | --- |\r\n| 🥾 | 🌿 |"
        let source = prefix + table + "\r\n\r\n## Next"
        let next = (source as NSString).range(of: "## Next").location
        let range = BlockJumpViewport.span(from: prefix.utf16.count, until: next, in: source as NSString)
        XCTAssertEqual((source as NSString).substring(with: range), table)
        let end = source.utf16.count
        XCTAssertEqual(BlockJumpViewport.span(from: end, until: end, in: source as NSString).length, 0)
    }
}
