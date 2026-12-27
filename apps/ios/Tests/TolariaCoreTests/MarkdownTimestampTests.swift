import Foundation
import XCTest
@testable import TolariaCore

final class MarkdownTimestampTests: XCTestCase {
    func testTimeAliasesPreserveHeadingIndentationAndFollowingText() throws {
        for (alias, name) in [("today", "date"), ("clock", "time"), ("timestamp", "datetime")] {
            let prefix = "👩🏻‍💻\r\n  ###\t"
            let tail = " **Review**\r\nNext"
            let input = prefix + "/" + alias
            let text = input + tail
            let cursor = NSRange(location: input.utf16.count, length: 0)
            let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: cursor))
            let options = MarkdownCatalog().choices(for: match, label: { _ in "Translated" })
            let picker = try XCTUnwrap(MarkdownPicker(match: match, options: options))
            XCTAssertEqual(picker.current.action?.rawValue, name)
            let edit = try XCTUnwrap(picker.accept(picker.current, in: text, selection: cursor))
            XCTAssertEqual(edit.applying(to: text), prefix + edit.replacement + tail)
            XCTAssertEqual(edit.selection.location, prefix.utf16.count + edit.replacement.utf16.count)
            XCTAssertEqual(edit.selection.length, 0)
            XCTAssertNil(picker.accept(picker.current, in: text + "!", selection: cursor))
            XCTAssertNil(picker.accept(picker.current, in: text, selection: cursor, composing: true))
        }
    }

    func testDateAndTimeChoicesWorkWithLocalizedTitles() throws {
        let options = try choices("/orario")
        XCTAssertEqual(options.compactMap { $0.action?.rawValue }, ["time"])
        XCTAssertEqual(try choices("/datetime").first?.action?.rawValue, "datetime")
        XCTAssertEqual(try choices("/date").first?.action?.rawValue, "date")
        XCTAssertEqual(try choices("/time").first?.action?.rawValue, "time")
    }

    func testLocalGregorianDateAndTimeIncludeLeadingZeroesAcrossMidnight() throws {
        let instant = try XCTUnwrap(ISO8601DateFormatter().date(from: "2027-01-03T23:59:59Z"))
        let west = try XCTUnwrap(TimeZone(secondsFromGMT: -3600))
        let east = try XCTUnwrap(TimeZone(secondsFromGMT: 3600))
        XCTAssertEqual(MarkdownTimestamp.date.text(at: instant, in: west), "2027-01-03")
        XCTAssertEqual(MarkdownTimestamp.time.text(at: instant, in: west), "22:59")
        XCTAssertEqual(MarkdownTimestamp.datetime.text(at: instant, in: east), "2027-01-04 00:59")
    }

    func testTimestampEventOnlyIdentifiesTheCommand() {
        for kind in [MarkdownTimestamp.date, .time, .datetime] {
            let event = TelemetryEvent.timestamp(kind)
            XCTAssertEqual(event.name, "mobile_editor_timestamp_inserted")
            XCTAssertEqual(event.values, ["kind": kind.rawValue])
        }
        XCTAssertNil(MarkdownAction.table.timestamp)
    }

    private func choices(_ text: String) throws -> [MarkdownChoice] {
        let cursor = NSRange(location: text.utf16.count, length: 0)
        let match = try XCTUnwrap(MarkdownCompletion(in: text, selection: cursor))
        return MarkdownCatalog().choices(for: match, label: { $0.rawValue == "time" ? "Orario" : "Traduzione" })
    }
}
