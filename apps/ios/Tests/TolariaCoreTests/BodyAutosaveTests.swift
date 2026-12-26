import XCTest
@testable import TolariaCore

final class BodyAutosaveTests: XCTestCase {
    func testDividerTypedBeforeTwoAutosaves() throws {
        try editTwice(original: "", first: "---\n", second: "---\nKeep this line", prefix: "")
    }

    func testPastedYAMLIsNotDuplicatedAfterAutosave() throws {
        let block = "---\ntitle: Paris\n---\n"
        try editTwice(original: "", first: block, second: block + "Spring", prefix: "")
    }

    func testHeaderRemainsOutsideDividerAcrossAutosaves() throws {
        let prefix = "\u{FEFF}---\nstatus: Office\n---\n"
        try editTwice(original: prefix + "Old", first: "---\n", second: "---\nNew", prefix: prefix)
    }

    func testExplicitModeChangeResetsTheBoundary() {
        var buffer = DraftBuffer(path: "A.md", original: "")
        buffer.text = "---\nstatus: In progress\n---\nOld"
        buffer.rebindBody()
        XCTAssertEqual(buffer.sourceForBody("New"), "---\nstatus: In progress\n---\nNew")
    }

    private func editTwice(original: String, first: String, second: String, prefix: String) throws {
        var buffer = DraftBuffer(path: "A.md", original: original)
        buffer.text = buffer.sourceForBody(first)
        let firstWrite = try XCTUnwrap(buffer.prepare())
        buffer.finish(firstWrite, success: true)
        buffer.text = buffer.sourceForBody(second)
        let secondWrite = try XCTUnwrap(buffer.prepare())
        XCTAssertEqual(secondWrite.expected, prefix + first)
        XCTAssertEqual(secondWrite.content, prefix + second)
    }
}
