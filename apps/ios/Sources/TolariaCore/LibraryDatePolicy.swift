import Foundation

/// Group labels only. The underlying days, rows, pagination and swipe receipts retain their original identities.
struct LibraryDatePolicy {
    enum Label: Equatable { case today, yesterday, earlier, earlierThisWeek, date(Date) }
    enum Stamp { case time, weekday, monthDay, date }

    struct Heading {
        let label: Label
        let first: Bool
    }

    private let calendar: Calendar
    private let today: Date

    init(now: Date = .now, calendar: Calendar = .current) {
        self.calendar = calendar
        today = calendar.startOfDay(for: now)
    }

    func headings(for days: [Date], tablet: Bool) -> [Date: Heading] {
        var result = [Date: Heading]()
        var previous: Label?
        for day in days {
            let title = label(day, tablet: tablet)
            guard previous != title else { continue }
            result[day] = Heading(label: title, first: result.isEmpty)
            previous = title
        }
        return result
    }

    private func label(_ day: Date, tablet: Bool) -> Label {
        if day == today { return .today }
        if day > today { return .date(day) }
        if age(of: day) == 1 { return .yesterday }
        if !tablet { return .earlier }
        return calendar.isDate(day, equalTo: today, toGranularity: .weekOfYear) ? .earlierThisWeek : .date(day)
    }

    func stamp(_ date: Date) -> Stamp {
        switch age(of: calendar.startOfDay(for: date)) {
        case 0, 1: .time
        case 2...6: .weekday
        default: calendar.isDate(date, equalTo: today, toGranularity: .year) ? .monthDay : .date
        }
    }

    private func age(of day: Date) -> Int {
        calendar.dateComponents([.day], from: day, to: today).day ?? .max
    }
}
