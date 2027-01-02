import XCTest
@testable import TolariaCore

final class CSVGridEditingTests: XCTestCase {
    let second = CSVAddress(row: 1, column: 1)
    let locale = Locale(identifier: "en_US")

    func testAddingColumnPreservesEveryExistingTokenAndFormula() throws {
        let start = "\u{FEFF}Item,Cost,Note\r\n\"Cafe\u{301}\",0024,\"one,\r\ntwo \"\"quotes\"\"\"\r\n"
        let file = start + "Lunch,18,\r\nTotal,=SUM(B2:B3),=B4*2\r\n"
        let grid = try XCTUnwrap(CSVDocument(file: file))
        let added = try XCTUnwrap(grid.addingColumn())
        let restored = LiteralFileFormat(file).source(added.source)
        let header = "\u{FEFF}Item,Cost,Note,\r\n\"Cafe\u{301}\",0024,\"one,\r\ntwo \"\"quotes\"\"\",\r\n"
        let expected = header + "Lunch,18,,\r\nTotal,=SUM(B2:B3),=B4*2,\r\n"
        XCTAssertEqual(Array(restored.utf8), Array(expected.utf8))
        let reopened = try XCTUnwrap(CSVDocument(file: restored))
        XCTAssertEqual(reopened.rowCount, 4)
        XCTAssertEqual(reopened.columnCount, 4)
        XCTAssertEqual(reopened.display(CSVAddress(row: 3, column: 2)), "84")
        let last = CSVAddress(row: 3, column: 3)
        XCTAssertEqual(reopened.raw(last), "")
        let edited = try XCTUnwrap(reopened.editing(last, value: "=C4+1"))
        XCTAssertEqual(edited.display(last), "85")
        XCTAssertTrue(edited.source.hasSuffix("Total,=SUM(B2:B3),=B4*2,=C4+1\n"))
    }

    func testAddingColumnKeepsMixedSeparatorsAndUnterminatedLastRow() throws {
        let grid = try XCTUnwrap(CSVDocument("A,B\rC,\"\"\nD,\r\n,"))
        XCTAssertEqual(grid.addingColumn()?.source, "A,B,\rC,\"\",\nD,,\r\n,,")
    }

    func testAddingColumnAccountsForRestoredBOMAndLineBreaksAtByteLimit() throws {
        let row = String(repeating: "a", count: 8_188) + ",b\r\n"
        let file = String(repeating: row, count: 32)
        let fits = "\u{FEFF}" + file.dropFirst(35)
        let grid = try XCTUnwrap(CSVDocument(file: fits))
        XCTAssertTrue(grid.canAddColumn)
        let added = try XCTUnwrap(grid.addingColumn())
        XCTAssertEqual(LiteralFileFormat(fits).source(added.source).utf8.count, CSVDocument.byteLimit)
        let tooLarge = try XCTUnwrap(CSVDocument(file: "\u{FEFF}" + file.dropFirst(34)))
        XCTAssertFalse(tooLarge.canAddColumn)
        XCTAssertNil(tooLarge.addingColumn())
    }

    func testAddingColumnStopsAtColumnAndTotalCellLimits() throws {
        let almostFull = try XCTUnwrap(CSVDocument(String(repeating: ",", count: 62)))
        let full = try XCTUnwrap(almostFull.addingColumn())
        XCTAssertEqual(full.columnCount, 64)
        XCTAssertFalse(full.canAddColumn)
        XCTAssertNil(full.addingColumn())
        let dense = try XCTUnwrap(CSVDocument(String(repeating: ",,,,,,,,,\n", count: 500)))
        XCTAssertFalse(dense.canAddColumn)
        XCTAssertNil(dense.addingColumn())
    }

    func testReverseSelectionReportsMixedFormatsAndClearsOnlyTheSelectedRegion() {
        let last = CSVAddress(row: 2, column: 26)
        let range = CSVRange(start: last, end: second)
        let single = CSVRange(start: second, end: second)
        let middle = CSVAddress(row: 2, column: 15)
        var formats = CSVFormats()
        XCTAssertEqual(range.name, "AA3:B2")
        XCTAssertEqual(single.name, "B2")
        XCTAssertEqual(formats.format(for: range), .number)
        formats.apply(.euro, to: range)
        XCTAssertEqual(formats.format(for: range), .euro)
        XCTAssertEqual(formats[middle], .euro)
        XCTAssertEqual(formats[.first], .number)
        formats.apply(.dollar, to: single)
        XCTAssertNil(formats.format(for: range))
        XCTAssertEqual(formats.format(for: single), .dollar)
        XCTAssertEqual(formats[middle], .euro)
        formats.apply(.number, to: range)
        XCTAssertEqual(formats.format(for: range), .number)
        XCTAssertEqual(formats[middle], .number)
    }

    func testFormattingUsesCalculatedValueAndNeverReplacesLiteralData() throws {
        let grid = try XCTUnwrap(CSVDocument("Item,Price\nCake,=1/4"))
        let value = grid.display(second)
        XCTAssertEqual(CSVNumberFormat.dollar.display(value, locale: locale), "$0.25")
        XCTAssertEqual(CSVNumberFormat.euro.display(value, locale: locale), "€0.25")
        XCTAssertEqual(CSVNumberFormat.percentage.display(value, locale: locale), "25%")
        XCTAssertEqual(CSVNumberFormat.number.display("0024"), "0024")
        for text in ["", "Cake", "#ERROR", "nan", "1e999"] {
            for format in CSVNumberFormat.allCases {
                XCTAssertEqual(format.display(text), text)
            }
        }
        XCTAssertEqual(CSVNumberFormat.percentage.display("1e308"), "1e308")
        XCTAssertEqual(grid.source, "Item,Price\nCake,=1/4")
    }
}
