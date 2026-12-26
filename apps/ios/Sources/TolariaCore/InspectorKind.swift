import Foundation

enum InspectorKind: String, CaseIterable {
    case text, number, date, boolean, status, url, list, color

    static func suggested(for key: String) -> Self {
        let name = NoteHeader.canonical(key)
        if ["tags", "keywords", "categories", "labels", "aliases"].contains(name) { return .list }
        if name.contains("status") { return .status }
        if name.contains("color") { return .color }
        let words = name.split(separator: "_")
        if !Set(words).isDisjoint(with: ["url", "website", "uri", "link"]) { return .url }
        if !Set(words).isDisjoint(with: ["date", "due", "start", "end", "scheduled", "deadline"]) { return .date }
        return .text
    }

    static func read(_ item: NoteProperty) -> Self {
        if item.isList { return .list }
        if item.plain, let literal = literalKind(item) { return literal }
        let hint = suggested(for: item.name)
        if hint != .text { return hint }
        return inferred(from: item)
    }

    private static func inferred(from item: NoteProperty) -> Self {
        let value = item.text ?? ""
        if hexColor(value[...]) { return .color }
        if webURL(value) != nil { return .url }
        if InspectorDate.parse(value) != nil { return .date }
        return .text
    }

    private static func literalKind(_ item: NoteProperty) -> Self? {
        guard let value = item.text else { return nil }
        if ["true", "yes", "false", "no"].contains(value.lowercased()) { return .boolean }
        return number.value(value) != nil ? .number : nil
    }

    private static func hexColor(_ value: Substring) -> Bool {
        guard value.first == "#", [4, 7, 9].contains(value.count) else { return false }
        return value.dropFirst().allSatisfy(\.isHexDigit)
    }

    func value(_ raw: String) -> String? {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        switch self {
        case .boolean:
            return String(["true", "yes", "1", "on"].contains(text.lowercased()))
        case .number:
            return Self.normalizedNumber(text[...])
        case .date:
            return InspectorDate.normalized(text[...])
        case .url:
            return Self.normalizedLink(text[...])
        case .list:
            return InspectorList.parts(text).flatMap { try? NoteValue.quoted($0.filter { !$0.isEmpty }) }
        case .text, .color, .status:
            return raw
        }
    }

    private static func normalizedLink(_ text: Substring) -> String? {
        let link = String(text)
        return link.isEmpty || webURL(link) != nil ? link : nil
    }

    static func webURL(_ text: String) -> URL? {
        guard let url = URL(string: text), ["https", "http"].contains(url.scheme?.lowercased() ?? ""),
              url.host?.isEmpty == false else { return nil }
        return url
    }

    private static func normalizedNumber(_ text: Substring) -> String? {
        let pattern = #"^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$"#
        guard text.range(of: pattern, options: .regularExpression) != nil else { return nil }
        let normalized = text.replacingOccurrences(of: ",", with: ".")
        guard let result = Decimal(string: normalized, locale: Locale(identifier: "en_US_POSIX")) else { return nil }
        return NSDecimalNumber(decimal: result).stringValue
    }
}

enum InspectorDate {
    private static var calendar: Calendar { Calendar(identifier: .gregorian) }

    static func normalized(_ text: Substring) -> String? {
        text.isEmpty ? "" : parse(String(text)).map(format)
    }

    static func parse(_ input: String) -> Date? {
        guard let requested = components(input[...]) else { return nil }
        guard let date = calendar.date(from: requested) else { return nil }
        return calendar.date(date, matchesComponents: requested) ? date : nil
    }

    static func format(_ value: Date) -> String {
        String(format: "%04d-%02d-%02d", calendar.component(.year, from: value),
               calendar.component(.month, from: value), calendar.component(.day, from: value))
    }

    private static func components(_ value: Substring) -> DateComponents? {
        let iso = #"^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?)?$"#
        if value.range(of: iso, options: .regularExpression) != nil {
            let parts = value.prefix(10).split(separator: "-").compactMap { Int($0) }
            guard parts.count == 3 else { return nil }
            return DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)
        }
        let slash = #"^\d{1,2}/\d{1,2}/(?:\d{2}|\d{4})$"#
        guard value.range(of: slash, options: .regularExpression) != nil else { return nil }
        let parts = value.split(separator: "/").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        let year = parts[2] < 100 ? 2000 + parts[2] : parts[2]
        return DateComponents(year: year, month: parts[0], day: parts[1], hour: 12)
    }
}
