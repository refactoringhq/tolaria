import Foundation

enum ViewDate {
    private static let calendar = Calendar(identifier: .gregorian)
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
        let base = calendar.date(bySettingHour: 12, minute: 0, second: 0, of: now) ?? now
        let normalized = value.lowercased()
        if let offset = named[normalized] { return calendar.date(byAdding: .day, value: offset, to: base) }
        return relative(normalized.split(whereSeparator: \.isWhitespace).map(String.init), base: base)
    }

    private static func absolute(_ value: String) -> Date? {
        if let day = InspectorDate.parse(value) { return day }
        if value.contains("T") { return try? Date(value, strategy: .iso8601) }
        guard value.count == 10, value.allSatisfy(\.isNumber), let seconds = Double(value) else { return nil }
        return Date(timeIntervalSince1970: seconds)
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
