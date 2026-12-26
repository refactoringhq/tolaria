import Foundation

enum ViewDate {
    private static var calendar: Calendar { Calendar(identifier: .gregorian) }
    private static let named = ["today": 0, "tomorrow": 1, "yesterday": -1]
    private static let units: [String: Calendar.Component] = [
        "day": .day, "week": .weekOfYear, "month": .month, "year": .year
    ]
    private static let numbers = [
        "", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"
    ]

    static func parse(_ text: String, now: Date) -> Date? {
        let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return nil }
        if value.first?.isNumber == true, let date = absolute(value) { return date }
        let base = calendar.startOfDay(for: now)
        let normalized = value.lowercased()
        if let offset = named[normalized] { return calendar.date(byAdding: .day, value: offset, to: base) }
        return relative(normalized.split(whereSeparator: \.isWhitespace).map(String.init), base: base)
    }

    private static func absolute(_ value: String) -> Date? {
        if value.count > 10 { return timestamp(value[...]) }
        if let day = InspectorDate.parse(value) { return calendar.startOfDay(for: day) }
        guard value.count == 10, value.allSatisfy(\.isNumber), let seconds = Double(value) else { return nil }
        return Date(timeIntervalSince1970: seconds)
    }

    // The inspector stores whole days. A saved view also compares instants, including
    // local clock times. Validate the entire input because Foundation accepts trailing text.
    private static let clock = try? NSRegularExpression(
        pattern: #"^[Tt ]((?:[01]\d|2[0-3]):[0-5]\d)(:[0-5]\d(?:\.\d+)?)?([Zz]|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?$"#
    )

    private static func timestamp(_ value: Substring) -> Date? {
        let day = String(value.prefix(10))
        let suffix = String(value.dropFirst(10))
        let range = NSRange(location: 0, length: suffix.utf16.count)
        guard InspectorDate.parse(day) != nil, let match = clock?.firstMatch(in: suffix, range: range) else {
            return nil
        }
        func part(_ index: Int) -> String? {
            let span = match.range(at: index)
            guard span.location != NSNotFound else { return nil }
            return (suffix as NSString).substring(with: span)
        }
        guard let time = part(1) else { return nil }
        let seconds = part(2) ?? ":00"
        let zone = part(3)?.uppercased()
        let local = Date.ISO8601FormatStyle(timeZone: .current)
            .year().month().day().time(includingFractionalSeconds: seconds.contains("."))
        let format = zone == nil ? local : local.timeZone(separator: .colon)
        let full = day + "T" + time + seconds + (zone ?? "")
        return try? Date(full, strategy: format)
    }

    private static func relative(_ parts: [String], base: Date) -> Date? {
        guard parts.count == 3 else { return nil }
        let future = parts[0] == "in"
        guard future || parts[2] == "ago" else { return nil }
        let fields = future ? parts.suffix(2) : parts.prefix(2)
        return offset(fields, from: base, future: future)
    }

    private static func offset(_ parts: ArraySlice<String>, from base: Date, future: Bool) -> Date? {
        guard let amount = parts.first, let raw = parts.last else { return nil }
        let unit = raw.hasSuffix("s") ? String(raw.dropLast()) : raw
        guard let component = units[unit], let count = number(amount), (0...100_000).contains(count) else {
            return nil
        }
        return calendar.date(byAdding: component, value: future ? count : -count, to: base)
    }

    private static func number(_ word: String) -> Int? {
        if word == "a" || word == "an" { return 1 }
        return numbers.firstIndex(of: word) ?? Int(word)
    }
}

enum ViewPattern {
    static func compile(_ pattern: String) -> NSRegularExpression? {
        guard !pattern.isEmpty, pattern.utf16.count <= 256, safe(pattern) else { return nil }
        return try? NSRegularExpression(pattern: pattern, options: .caseInsensitive)
    }

    private static func safe(_ pattern: String) -> Bool {
        // Keep quantifiers on atoms, reject backreferences, and bound total repetition.
        let literal = pattern.replacingOccurrences(of: #"\\.|\[[^\]]*\]"#, with: "_", options: .regularExpression)
        let group = #"\)\s*(?:\*|\+|\?|\{)"#
        guard literal.range(of: group, options: .regularExpression) == nil,
              pattern.range(of: #"\\[1-9]"#, options: .regularExpression) == nil else { return false }
        let repeats = literal.filter { "*+?{".contains($0) }
        return repeats.count <= 25
    }
}
