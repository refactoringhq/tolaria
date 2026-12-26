import XCTest
@testable import TolariaCore

final class InspectorBaselineTests: XCTestCase {
    let source = "---\nstatus: started\n---\n# Development"

    func testReadOnlyChangesOutsideHeaderRemainCompatible() {
        let baseline = InspectorBaseline(source)
        XCTAssertTrue(baseline.matches(source + "\nExtra text"))
        XCTAssertTrue(InspectorBaseline("# A").matches("# B"))
    }

    func testChangedHeaderBlocksStaleSaveEvenAfterAutosave() {
        let baseline = InspectorBaseline(source)
        XCTAssertFalse(baseline.matches(source.replacingOccurrences(of: "started", with: "finished")))
        XCTAssertFalse(baseline.matches("# Development"))
        XCTAssertFalse(InspectorBaseline("# A").matches(source))
        XCTAssertFalse(baseline.matches("---\nstatus: started"))
    }

    func testExactBytesAreComparedEvenForEquivalentUnicode() {
        XCTAssertFalse(InspectorBaseline("---\ntitle: é\n---\n").matches("---\ntitle: e\u{301}\n---\n"))
    }
}
