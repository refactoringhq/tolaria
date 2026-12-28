import XCTest
@testable import TolariaCore

final class ReadingDocumentTests: XCTestCase {
    func testNestedBulletsFollowMobileDepthAndKeepNumberedPrefixes() {
        let source = "- Parent\n  * Child\n    + Detail\n\t- Next\n      - Deep\n  012) Numbered"
        let rows = ReadingDocument(source: source).rows
        let markers = rows.compactMap { row -> String? in
            guard case .list(let marker) = row.kind else { return nil }
            return marker
        }
        XCTAssertEqual(markers, ["•", "◦", "▪", "◦", "•", "012)"])
        for row in rows {
            let span = NSRange(location: row.start, length: row.text.utf16.count)
            XCTAssertEqual((source as NSString).substring(with: span), row.text)
        }
    }

    func testTaskOnlyChangesOneMarkerAcrossBOMHeaderEmojiAndMixedNewlines() throws {
        let header = "\u{FEFF}---\r\ntitle: Test\r\nlabels:\r\n  - '[ ] untouched'\r\n---\r\n"
        let body = "# 👩🏽‍💻\r\n\n  * [X] Done [[link]]\r\n- [ ] Next\rLast"
        let snapshot = header + body
        let reading = ReadingDocument(source: snapshot)
        let done = try XCTUnwrap(reading.toggle(line: 2))
        XCTAssertEqual(done.applied(to: snapshot, writable: true),
                       header + body.replacingOccurrences(of: "[X]", with: "[ ]"))
        XCTAssertNil(done.applied(to: snapshot, writable: false))
        XCTAssertNil(done.applied(to: snapshot + " stale", writable: true))
        XCTAssertNil(reading.toggle(line: 0))
        XCTAssertNil(reading.toggle(line: 1))
        XCTAssertNil(reading.toggle(line: 40))
        let next = try XCTUnwrap(reading.toggle(line: 3))
        XCTAssertEqual(next.applied(to: snapshot, writable: true),
                       header + body.replacingOccurrences(of: "[ ]", with: "[x]"))
    }

    func testIgnoresTasksInLiteralRegionsAndUnclosedFences() {
        let input = "~~~swift\n- [ ] code\n~~~\n<pre>\n- [ ] raw\n</pre>\n- [ ] ok\n$$\n- [ ] math\n$$\n~~~\n- [ ] end"
        let reading = ReadingDocument(source: input)
        let toggles = (0..<12).filter { reading.toggle(line: $0) != nil }
        XCTAssertEqual(toggles, [6])
        XCTAssertNil(ReadingDocument(source: "---\ntitle: bad\n- [ ] raw").toggle(line: 2))
    }

    func testReadingRowsKeepBodyOffsetsForBlockAndTableEditing() throws {
        let header = "---\r\ntype: Note\r\n---\r\n"
        let body = "# 🥑\r\n\r\n| Name | Qty |\r\n| :--- | ---: |\r\n| A\\|B | 2 |\r\n\r\n~~~mermaid\r\nA-->B\r\n~~~"
        let reading = ReadingDocument(source: header + body)
        XCTAssertEqual(reading.rows.map(\.line), [0, 2, 6])
        let first = try XCTUnwrap(reading.rows.first)
        guard case .heading(1) = first.kind else { return XCTFail("Missing heading") }
        let tableRow = try XCTUnwrap(reading.rows.first { $0.line == 2 })
        guard case .table(let table) = tableRow.kind else { return XCTFail("Missing table") }
        XCTAssertEqual(table[1, 0], "A|B")
        XCTAssertEqual(table.alignments, [.left, .right])
        let cell = try XCTUnwrap(reading.offset(in: table, at: MarkdownTable.Position(row: 1, column: 1)))
        XCTAssertEqual(table.position(at: cell), MarkdownTable.Position(row: 1, column: 1))
        let source = try XCTUnwrap(reading.rows.last)
        guard case .block(let block) = source.kind else { return XCTFail("Missing fence") }
        XCTAssertEqual(block.kind, .mermaid)
        XCTAssertEqual(block.range.location, (body as NSString).range(of: "~~~mermaid").location)
        XCTAssertEqual(block.content, "A-->B")
    }

    func testQuoteListsRuleAndTaskLabelsDoNotExposeFormattingPrefixes() {
        let input = "> Quote\n3. Number\n- Bullet\n- [ ] Action\n---\nBody"
        let reading = ReadingDocument(source: input)
        XCTAssertEqual(reading.rows.map(\.text), ["Quote", "Number", "Bullet", "Action", "", "Body"])
    }
}
