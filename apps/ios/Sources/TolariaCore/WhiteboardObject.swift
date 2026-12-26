import Foundation

/// Edit only selected JSON fields. Never re-encode unrelated numbers, strings or future records.
struct WhiteboardObject {
    private struct Field {
        let name: String
        let prefix: String
        var value: String
    }

    private let beginning: String
    private let ending: String
    private var fields: [Field] = []

    init?(_ source: String?) {
        guard let source else { return nil }
        let bytes = Array(source.utf8)
        guard let start = bytes.firstIndex(of: 123), let end = bytes.lastIndex(of: 125), start < end else {
            return nil
        }
        let inside = bytes[(start + 1)..<end]
        guard let prefix = String(bytes: bytes[...start], encoding: .utf8),
              let suffix = String(bytes: bytes[end...], encoding: .utf8) else { return nil }
        beginning = prefix
        ending = suffix
        if inside.allSatisfy({ $0 <= 32 }) { return }
        var names = Set<String>()
        for span in Self.split(inside, at: 44) {
            guard let field = Self.readField(span), names.insert(field.name).inserted else { return nil }
            fields.append(field)
        }
    }

    var source: String { beginning + fields.map { $0.prefix + $0.value }.joined(separator: ",") + ending }
    var keys: [String] { fields.map(\.name) }

    subscript(name: String) -> String? {
        get { fields.first { $0.name == name }?.value }
        set {
            guard let newValue else {
                fields.removeAll { $0.name == name }
                return
            }
            if let index = fields.firstIndex(where: { $0.name == name }) {
                fields[index].value = newValue
            } else if let key = Self.encode(name) {
                fields.append(Field(name: name, prefix: key + ":", value: newValue))
            }
        }
    }

    mutating func remove(_ names: Set<String>) {
        fields.removeAll { names.contains($0.name) }
    }

    static func encode(_ value: Any) -> String? {
        let options: JSONSerialization.WritingOptions = [.fragmentsAllowed, .sortedKeys, .withoutEscapingSlashes]
        guard let data = try? JSONSerialization.data(withJSONObject: value, options: options) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func readField(_ bytes: ArraySlice<UInt8>) -> Field? {
        let pair = split(bytes, at: 58)
        guard pair.count == 2, let key = try? JSONDecoder().decode(String.self, from: Data(pair[0])) else { return nil }
        guard let prefix = String(bytes: pair[0], encoding: .utf8),
              let value = String(bytes: pair[1], encoding: .utf8) else { return nil }
        return Field(name: key, prefix: prefix + ":", value: value)
    }

    // Only scan an object after Foundation has validated the full JSON document.
    private static func split(_ bytes: ArraySlice<UInt8>, at separator: UInt8) -> [ArraySlice<UInt8>] {
        var ranges: [ArraySlice<UInt8>] = []
        var cursor = bytes.startIndex
        var scanner = BoardJSONScanner()
        for index in bytes.indices {
            let byte = bytes[index]
            if scanner.topLevel && byte == separator {
                ranges.append(bytes[cursor..<index])
                cursor = index + 1
            }
            scanner.consume(byte)
        }
        ranges.append(bytes[cursor...])
        return ranges
    }
}

private struct BoardJSONScanner {
    private var quoted = false
    private var escaped = false
    private var depth = 0

    var topLevel: Bool { !quoted && depth == 0 }

    mutating func consume(_ byte: UInt8) {
        if escaped { escaped = false; return }
        if byte == 34 { quoted.toggle(); return }
        if quoted { escaped = byte == 92; return }
        switch byte {
        case 123, 91: depth += 1
        case 125, 93: depth -= 1
        default: break
        }
    }
}
