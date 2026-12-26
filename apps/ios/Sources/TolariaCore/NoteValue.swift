import Foundation
import Yams

/// The inspector accepts strings, comma-delimited tags and explicit YAML flow lists.
/// YAML quoting is applied to individual values, never to the surrounding document.
struct NoteValue {
    let encoded: String
    let items: [String]
    let isList: Bool
    private let plain: Bool

    /// The inspector already converted the field. Its explicit kind takes precedence over
    /// an old scalar's quoting, a list-shaped string or the name of the property.
    init(_ input: String, kind: InspectorKind) throws {
        isList = kind == .list
        plain = kind == .number || kind == .boolean
        switch kind {
        case .list:
            items = try Self.parseList(input)
            encoded = try Self.quoted(items)
        case .number, .boolean:
            guard kind.value(input) == input else { throw NotePropertyError.unsupportedValue }
            items = [input]
            encoded = input
        case .text, .date, .color, .status, .url:
            items = [input]
            encoded = try Self.quoted(input)
        }
    }

    func matches(_ item: NoteProperty?) -> Bool {
        guard let item, let values = item.items, values.count == items.count,
              item.isList == isList else { return false }
        guard zip(values, items).allSatisfy({ $0.utf8.elementsEqual($1.utf8) }) else { return false }
        return isList || item.plain == plain
    }

    init(_ input: String, key: String, original: NoteProperty?) throws {
        if Self.isArray(input) {
            items = try Self.parseList(input)
            isList = true
        } else if original?.isList == true || Self.listKeys.contains(key) {
            items = Self.splitList(input)
            isList = true
        } else {
            items = [input]
            isList = false
        }
        if isList {
            encoded = try Self.quoted(items)
            plain = false
        } else {
            encoded = try Self.encodeScalar(input, key: key, original: original)
            plain = encoded == input
        }
    }

    private static let listKeys = ["aliases", "tags", "_list_properties_display", "_pinned_properties"]
    private static let flags = ["_favorite", "_archived", "_organized", "visible"]

    private static func isArray(_ value: String) -> Bool {
        value.hasPrefix("[") && !value.hasPrefix("[[") && value.hasSuffix("]")
    }

    private static func parseList(_ input: String) throws -> [String] {
        guard let list = try Yams.compose(yaml: input)?.sequence else { throw NotePropertyError.unsupportedValue }
        return try list.map {
            guard let text = $0.scalar?.string else { throw NotePropertyError.unsupportedValue }
            return text
        }
    }

    private static func splitList(_ input: String) -> [String] {
        if input.isEmpty { return [] }
        let pattern = #"\s*\[\[[^\]]+\]\]|[^,\n]+"#
        guard let expression = try? NSRegularExpression(pattern: pattern) else { return [input] }
        let matches = expression.matches(in: input, range: NSRange(input.startIndex..., in: input))
        return matches.compactMap { result in
            guard let range = Range(result.range, in: input) else { return nil }
            let item = input[range].trimmingCharacters(in: .whitespaces)
            return item.isEmpty ? nil : item
        }
    }

    private static func encodeScalar(_ value: String, key: String, original: NoteProperty?) throws -> String {
        if flags.contains(key) && ["true", "false"].contains(value) { return value }
        if original?.plain == false || original?.block == true { return try quoted(value) }
        if ["title", "status", "type"].contains(key) { return try quoted(value) }
        let number = #"^-?(?:0|[1-9]\d*)(?:\.\d+)?$"#
        if value.range(of: number, options: .regularExpression) != nil { return value }
        if ["true", "false"].contains(value) { return value }
        return try quoted(value)
    }

    static func quoted<Value: Encodable>(_ value: Value) throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .withoutEscapingSlashes
        guard let result = String(data: try encoder.encode(value), encoding: .utf8) else {
            throw NotePropertyError.unsupportedValue
        }
        return result.replacingOccurrences(of: "\u{0085}", with: "\\u0085")
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }

    static func encodedKey(_ key: String) throws -> String {
        if key.range(of: #"^[A-Za-z_][A-Za-z0-9 _-]*$"#, options: .regularExpression) != nil { return key }
        return try quoted(key)
    }
}
