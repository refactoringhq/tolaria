import XCTest
@testable import TolariaCore

final class CSVDocumentTests: XCTestCase {
    let second = CSVAddress(row: 1, column: 1)
    let total = CSVAddress(row: 3, column: 1)

    func testEditsOnlyReplaceOneFieldWithoutReserializingOtherTokens() throws {
        let start = "\u{FEFF}\"Café\",Cost,Notes\r\n\"Tickets\","
        let end = ",\"two\r\nlines\"\n🍎,,\"a \"\"quote\"\"\"\r"
        let grid = try XCTUnwrap(CSVDocument(start + "\"0024\"" + end))
        XCTAssertEqual(grid.rowCount, 3)
        XCTAssertEqual(grid.columnCount, 3)
        XCTAssertEqual(grid.raw(.first), "Café")
        XCTAssertEqual(grid.raw(second), "0024")
        XCTAssertEqual(grid.raw(CSVAddress(row: 1, column: 2)), "two\r\nlines")
        XCTAssertEqual(grid.raw(CSVAddress(row: 2, column: 2)), "a \"quote\"")
        let updated = try XCTUnwrap(grid.editing(second, value: "e\u{301},\"4\"\n42"))
        let expected = start + "\"e\u{301},\"\"4\"\"\n42\"" + end
        XCTAssertEqual(Array(updated.source.utf8), Array(expected.utf8))
        XCTAssertEqual(grid.editing(second, value: "")?.source, start + "\"\"" + end)
    }

    func testUnquotedFieldIsEscapedWhenNecessaryAndUnicodeIsByteSensitive() throws {
        let grid = try XCTUnwrap(CSVDocument("Name,City\nA,Café"))
        let updated = try XCTUnwrap(grid.editing(second, value: "Cafe\u{301}"))
        XCTAssertEqual(Array(updated.source.utf8), Array("Name,City\nA,Cafe\u{301}".utf8))
        XCTAssertEqual(grid.editing(second, value: "Hi, \"A\"")?.source, "Name,City\nA,\"Hi, \"\"A\"\"\"")
        XCTAssertNil(grid.editing(total, value: "42"))
        XCTAssertNil(grid.editing(second, value: "a\0b"))
    }

    func testAppendPreservesLineEndingStyleAndTrailingTerminatorPolicy() throws {
        for separator in ["\r\n", "\n", "\r"] {
            for suffix in ["", separator] {
                let body = "Item,Cost,Qty" + separator + "Test,," + suffix
                let grid = try XCTUnwrap(CSVDocument(body))
                let added = try XCTUnwrap(grid.addingRow())
                XCTAssertEqual(added.rowCount, 3)
                XCTAssertEqual(added.source, "Item,Cost,Qty" + separator + "Test,," + separator + ",," + suffix)
            }
        }
        XCTAssertEqual(CSVDocument("x,y")?.addingRow()?.source, "x,y\n,")
    }

    func testNonTabularMalformedAndLargeFilesUseRawFallback() {
        let wide = Array(repeating: "1", count: 65).joined(separator: ",")
        let dense = Array(repeating: "1", count: 11).joined(separator: ",") + "\n"
        for text in ["", "not,valid\"csv", "\"bad\",\"quote", "\"bad\"x,", "x;y", "a,b\nx", "a\0,b",
                     "---\n_format: sheet\n---\nx,y", "a,b\n\n1,2", wide, String(repeating: dense, count: 500),
                     String(repeating: "x,y\n", count: 501), String(repeating: "x", count: 262_145) + ",y"] {
            XCTAssertTrue(CSVDocument(text) == nil)
        }
        XCTAssertNil(CSVDocument(String(repeating: "x,y\n", count: 500))?.addingRow())
    }

    func testBudgetRecalculatesWithoutSavingComputedValues() throws {
        let grid = try XCTUnwrap(CSVDocument("Item,Cost,Qty\nTickets,24,2\nLunch,18,2\nTotal,=SUM(B2:B3),=B4*C2"))
        let quantity = CSVAddress(row: 3, column: 2)
        XCTAssertEqual(grid.display(total), "42")
        XCTAssertEqual(grid.display(quantity), "84")
        let changed = try XCTUnwrap(grid.editing(second, value: "25"))
        XCTAssertEqual(changed.display(quantity), "86")
        XCTAssertTrue(changed.source.hasSuffix("Total,=SUM(B2:B3),=B4*C2"))
        XCTAssertEqual(grid.editing(total, value: "=average(B2:B3)")?.display(total), "21")
        XCTAssertEqual(grid.editing(total, value: "=B2 / 2.5")?.display(total), "9.6")
        XCTAssertEqual(grid.editing(total, value: "=B2 - 2")?.display(total), "22")
        XCTAssertEqual(grid.editing(total, value: "=B2 + C2")?.display(total), "26")
    }

    func testInvalidFormulaRemainsRawAndCannotBeSetAsAFormula() throws {
        let grid = try XCTUnwrap(CSVDocument("x,y\n=B2,=WEBSERVICE(A1)"))
        XCTAssertEqual(grid.raw(second), "=WEBSERVICE(A1)")
        XCTAssertEqual(grid.display(second), "#ERROR")
        for value in ["=A2", "=B2", "=A1", "=Z9", "=1/0", "=SUM(A1:B2)", "=AVERAGE(B2:B1)",
                      "=SUM(B1:B200000)", "=WEBSERVICE(A1)", "=NaN", "=1e999", "=1+2*3"] {
            XCTAssertTrue(grid.editing(second, value: value) == nil, value)
        }
        let chain = (2...100).map { "=A\($0)+A\($0),1" }.joined(separator: "\n") + "\n1,1"
        XCTAssertEqual(CSVDocument(chain)?.display(.first), "#ERROR")
    }

    func testDepthLimitOnlyRejectsTheOverlongPathRegardlessOfEvaluationOrder() throws {
        let forward = (2...17).map { "=A\($0),1" }.joined(separator: "\n") + "\n1,1"
        let grid = try XCTUnwrap(CSVDocument(forward))
        XCTAssertEqual(grid.display(.first), "#ERROR")
        for row in 1...16 {
            XCTAssertEqual(grid.display(CSVAddress(row: row, column: 0)), "1")
        }

        let reverse = "1,1\n" + (1...16).map { "=A\($0),1" }.joined(separator: "\n")
        let mirrored = try XCTUnwrap(CSVDocument(reverse))
        XCTAssertEqual(mirrored.display(CSVAddress(row: 15, column: 0)), "1")
        XCTAssertEqual(mirrored.display(CSVAddress(row: 16, column: 0)), "#ERROR")
    }

    func testAveragesIgnoreBlanksAndWhitespaceCannotJoinTokens() throws {
        let grid = try XCTUnwrap(CSVDocument("A,10\nB,\nC,  \nTotal,=AVERAGE(B1:B3)"))
        XCTAssertEqual(grid.display(total), "10")
        XCTAssertNil(grid.editing(total, value: "=AVERAGE(B2:B3)"))
        XCTAssertEqual(grid.editing(total, value: "= AVERAGE( B1 : B3 )")?.display(total), "10")
        XCTAssertEqual(grid.editing(total, value: "= SUM( B2 : B3 )")?.display(total), "0")
        for value in ["=1 2", "=B 1", "=S UM(B1:B2)", "=1. 2", "=B1 + 1 1"] {
            XCTAssertNil(grid.editing(total, value: value), value)
        }
    }

    func testRepeatedReferencesReuseCalculatedCellsAndInvalidateAfterAnEdit() throws {
        let number = String(repeating: " ", count: 8_191) + "1"
        let header = [number] + (0...8).map { column in
            let cell = CSVAddress.label(column) + "1"
            return "=\(cell)+\(cell)"
        }
        let row = Array(repeating: "=J1", count: 10).joined(separator: ",")
        let body = header.joined(separator: ",") + "\n" + String(repeating: row + "\n", count: 499)
        let grid = try XCTUnwrap(CSVDocument(body))
        let last = CSVAddress(row: 499, column: 9)
        XCTAssertEqual(grid.display(last), "512")
        XCTAssertEqual(grid.editing(.first, value: "2")?.display(last), "1024")
    }

    func testSizeLimitIncludesRestoredByteOrderMarkAndLineBreaks() throws {
        let row = String(repeating: "a", count: 8_188) + ",b\r\n"
        let file = String(repeating: row, count: 32)
        XCTAssertEqual(file.utf8.count, CSVDocument.byteLimit)
        let grid = try XCTUnwrap(CSVDocument(file: file))
        XCTAssertNil(grid.editing(second, value: "bc"))
        XCTAssertNil(grid.addingRow())
        XCTAssertNil(CSVDocument(file: "\u{FEFF}" + file))
        let marked = "\u{FEFF}" + file.dropFirst(3)
        let format = LiteralFileFormat(marked)
        let original = try XCTUnwrap(CSVDocument(file: marked))
        let edited = try XCTUnwrap(original.editing(second, value: "c"))
        XCTAssertEqual(format.source(edited.source).utf8.count, CSVDocument.byteLimit)
        XCTAssertNil(edited.editing(second, value: "cc"))
    }

    func testColumnsBeyondZUseSpreadsheetAddresses() throws {
        let row = Array(repeating: "1", count: 64).joined(separator: ",")
        let grid = try XCTUnwrap(CSVDocument(row))
        XCTAssertEqual(CSVAddress(row: 0, column: 63).name, "BL1")
        XCTAssertEqual(grid.editing(.first, value: "=AA1+BL1")?.display(.first), "2")
    }
}
