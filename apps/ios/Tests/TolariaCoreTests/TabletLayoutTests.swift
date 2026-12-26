import XCTest
@testable import TolariaCore

final class TabletLayoutTests: XCTestCase {
    func testLibraryDoesNotStartHiddenInPortrait() {
        let portrait = TabletLayout(width: 820)
        XCTAssertEqual(portrait.initial, .notes)
        XCTAssertEqual(portrait.inspecting(from: .notes), .notes)
        XCTAssertEqual(portrait.inspecting(from: .editor), .editor)
        XCTAssertEqual(portrait.inspecting(from: .library), .library)
    }

    func testInspectorKeepsTheListOnlyIfTheDocumentStillFits() {
        XCTAssertEqual(TabletLayout(width: 1180).initial, .library)
        XCTAssertEqual(TabletLayout(width: 1249).inspecting(from: .notes), .editor)
        XCTAssertEqual(TabletLayout(width: 1250).inspecting(from: .library), .notes)
        XCTAssertEqual(TabletLayout(width: 1510).inspecting(from: .library), .library)
        XCTAssertEqual(TabletLayout(width: 1510).inspecting(from: .editor), .editor)
    }
}
