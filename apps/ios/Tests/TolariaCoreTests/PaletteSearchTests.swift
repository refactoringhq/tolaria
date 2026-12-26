import XCTest
@testable import TolariaCore

final class PaletteSearchTests: XCTestCase {
    let labels = [
        PaletteEntry("Toggle raw editor", group: "Note", keywords: ["source"]),
        PaletteEntry("Find in vault", group: "Search", keywords: ["match"]),
        PaletteEntry("Edit", group: "Note", keywords: ["modify"]),
        PaletteEntry("Edit view", group: "Views", keywords: ["filters"]),
        PaletteEntry("Édit in editor", group: "Views", keywords: ["source"])
    ]

    func testTitleRanksExactThenPrefixThenInteriorWithStableTies() {
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "  eDIT  "), [2, 3, 4, 0])
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "  "), [0, 1, 2, 3, 4])
    }

    func testContextAndSecondaryTermsMustAllMatch() {
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "source"), [0, 4])
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "views source"), [4])
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "view\tfilter"), [3])
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "find editor"), [])
        XCTAssertEqual(PaletteEntry.ranked(labels, for: "notes"), [])
    }

    func testFirstArrowStartsFromTheDefaultReturnTarget() {
        XCTAssertEqual(PaletteEntry.step(nil, by: 1, count: 2), 1)
        XCTAssertEqual(PaletteEntry.step(nil, by: 1, count: 1), 0)
        XCTAssertNil(PaletteEntry.step(nil, by: 1, count: 0))
    }

    func testKeyboardNavigationClampsWithoutInvalidSelection() {
        XCTAssertEqual(PaletteEntry.step(nil, by: -1, count: 8), 0)
        XCTAssertEqual(PaletteEntry.step(2, by: 1, count: 8), 3)
        XCTAssertEqual(PaletteEntry.step(7, by: 1, count: 8), 7)
        XCTAssertEqual(PaletteEntry.step(4, by: -1, count: 2), 1)
        XCTAssertNil(PaletteEntry.step(4, by: -1, count: 0))
    }
}
