import Foundation

/// Foundation can collapse duplicate object members and accept trailing commas.
/// Verify that decoding retained every key, including those in nested objects.
struct MergedConfiguration {
    private var string = false
    private var escaped = false
    private var comma = false
    private var members = 0

    static func accepts(_ source: String) throws -> Bool {
        let value = try JSONSerialization.jsonObject(with: Data(source.utf8))
        guard let object = value as? [String: Any] else { return false }
        var scanner = Self()
        for character in source.unicodeScalars where !character.properties.isWhitespace {
            try scanner.consume(character)
        }
        return countMembers(in: object) == scanner.members
    }

    private static func countMembers(in value: Any) -> Int {
        if let object = value as? [String: Any] {
            return object.values.reduce(object.count) { $0 + countMembers(in: $1) }
        }
        guard let list = value as? [Any] else { return 0 }
        return list.reduce(0) { $0 + countMembers(in: $1) }
    }

    private mutating func consume(_ character: Unicode.Scalar) throws {
        if string {
            consumeString(character)
            return
        }
        if comma, character == "}" || character == "]" { throw GitFailure.unsupportedConflict }
        comma = character == ","
        string = character == "\""
        if character == ":" { members += 1 }
    }

    private mutating func consumeString(_ character: Unicode.Scalar) {
        if escaped {
            escaped = false
        } else if character == "\\" {
            escaped = true
        } else if character == "\"" {
            string = false
        }
    }
}
