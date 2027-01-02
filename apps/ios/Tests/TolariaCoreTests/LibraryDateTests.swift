import XCTest
@testable import TolariaCore

final class LibraryDateTests: XCTestCase {
    private var calendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Europe/Rome") ?? .gmt
        calendar.firstWeekday = 2
        return calendar
    }

    func testPhoneCollapsesOnlyTheHeadingsForEarlierDays() throws {
        let days = try dates()
        let labels = LibraryDatePolicy(now: days[0], calendar: calendar).headings(for: days, tablet: false)
        XCTAssertEqual(days.compactMap { labels[$0]?.label }, [.today, .yesterday, .earlier])
        XCTAssertEqual(labels[days[0]]?.first, true)
        XCTAssertEqual(labels[days[2]]?.first, false)
        let old = Array(days.dropFirst(2))
        let older = LibraryDatePolicy(now: days[0], calendar: calendar).headings(for: old, tablet: false)
        XCTAssertEqual(older[days[2]]?.first, true)
        XCTAssertEqual(older.count, 1)
    }

    func testTabletRespectsTheCalendarWeekAcrossTheNewYear() throws {
        let days = try dates()
        let now = days[0]
        let labels = LibraryDatePolicy(now: now, calendar: calendar).headings(for: days, tablet: true)
        XCTAssertEqual(days.compactMap { labels[$0]?.label }, [
            .today, .yesterday, .earlierThisWeek, .date(days[4]), .date(days[5])
        ])
        var sunday = calendar
        sunday.firstWeekday = 1
        let other = LibraryDatePolicy(now: now, calendar: sunday).headings(for: days, tablet: true)
        XCTAssertNil(other[days[4]])
        XCTAssertEqual(other[days[5]]?.label, .date(days[5]))
    }

    func testRowTimestampsDistinguishTheLastSixDaysAndFutureDates() throws {
        let days = try dates()
        let policy = LibraryDatePolicy(now: days[0], calendar: calendar)
        XCTAssertEqual(days.map(policy.stamp), [.time, .time, .weekday, .weekday, .weekday, .date])
        let future = try XCTUnwrap(calendar.date(byAdding: .day, value: 1, to: days[0]))
        XCTAssertEqual(policy.headings(for: [future], tablet: false)[future]?.label, .date(future))
        XCTAssertEqual(policy.stamp(future), .monthDay)
    }

    func testYesterdayOnShortClockChangeDayUsesLocalDates() throws {
        let now = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 3, day: 30)))
        let prior = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 3, day: 29)))
        let policy = LibraryDatePolicy(now: now, calendar: calendar)
        XCTAssertEqual(policy.headings(for: [prior], tablet: true)[prior]?.label, .yesterday)
        XCTAssertEqual(policy.stamp(prior), .time)
    }

    private func dates() throws -> [Date] {
        let saturday = try XCTUnwrap(calendar.date(from: DateComponents(year: 2027, month: 1, day: 2)))
        return try [0, -1, -2, -5, -6, -7].map {
            try XCTUnwrap(calendar.date(byAdding: .day, value: $0, to: saturday))
        }
    }
}
