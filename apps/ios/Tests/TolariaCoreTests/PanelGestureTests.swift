import XCTest
@testable import TolariaCore

final class PanelGestureTests: XCTestCase {
    let edge = PanelGesture(start: 12, width: 820, rtl: false)

    func testDividerSideGestureMovesOneOrTwoColumnsAndClampsAtEnds() {
        XCTAssertEqual(edge.stage(from: .library, horizontal: -82, vertical: 3), .notes)
        XCTAssertEqual(edge.stage(from: .library, horizontal: -300, vertical: 3), .editor)
        XCTAssertEqual(edge.stage(from: .editor, horizontal: 100, vertical: 3), .notes)
        XCTAssertEqual(edge.stage(from: .editor, horizontal: 310, vertical: 3), .library)
        XCTAssertNil(edge.stage(from: .editor, horizontal: -200, vertical: 0))
        XCTAssertNil(edge.stage(from: .library, horizontal: 88, vertical: 0))
    }

    func testBodyTapsSelectionsAndDiagonalDragsDoNotMovePanels() {
        let middle = PanelGesture(start: 340, width: 600, rtl: false)
        XCTAssertNil(middle.stage(from: .notes, horizontal: 220, vertical: 0))
        XCTAssertNil(edge.stage(from: .notes, horizontal: 45, vertical: 0))
        XCTAssertNil(edge.stage(from: .notes, horizontal: -120, vertical: -94))
        XCTAssertFalse(middle.closesInspector(horizontal: 124, vertical: 3))
    }

    func testInspectorHasAWiderLeadingTargetThanTheColumnDivider() {
        for width: CGFloat in [320, 390, 430] {
            for rtl in [true, false] {
                let start = width * (rtl ? 0.9 : 0.1)
                let drag: CGFloat = rtl ? -110 : 110
                let panel = PanelGesture(start: start, width: width, rtl: rtl)
                XCTAssertTrue(panel.closesInspector(horizontal: drag, vertical: 4))
                XCTAssertFalse(panel.closesInspector(horizontal: -drag, vertical: 3))
                XCTAssertFalse(panel.closesInspector(horizontal: drag, vertical: -96))
                XCTAssertNil(panel.stage(from: .notes, horizontal: drag, vertical: 2))
            }
        }
        let row = PanelGesture(start: 45, width: 390, rtl: false)
        XCTAssertFalse(row.closesInspector(horizontal: 123, vertical: 3))
    }

    func testLeadingDismissGestureRespectsTheWritingDirection() {
        let mirrored = PanelGesture(start: 800, width: 820, rtl: true)
        XCTAssertTrue(mirrored.closesInspector(horizontal: -79, vertical: 1))
        XCTAssertTrue(edge.closesInspector(horizontal: 86, vertical: -1))
        XCTAssertFalse(edge.closesInspector(horizontal: -86, vertical: 0))
        XCTAssertEqual(mirrored.stage(from: .notes, horizontal: 135, vertical: 2), .editor)
    }
}
