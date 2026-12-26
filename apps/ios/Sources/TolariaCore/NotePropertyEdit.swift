import Foundation

extension NoteHeader {
    func setting(
        _ key: String, value: String?, kind: InspectorKind? = nil, in document: MarkdownDocument
    ) throws -> String {
        let name = try Self.propertyName(key)
        let canonical = Self.canonical(name)
        let previous = properties[canonical]
        if previous == nil && value == nil { return document.yaml }
        guard editable, previous == nil || previous?.items != nil else { throw NotePropertyError.unsupportedValue }
        if kind == nil, let value, previous?.text?.utf8.elementsEqual(value.utf8) == true { return document.yaml }
        let replacement = try value.map { text in
            if let kind { return try NoteValue(text, kind: kind) }
            return try NoteValue(text, key: canonical, original: previous)
        }
        if kind != nil, replacement?.matches(previous) == true { return document.yaml }
        let edit = PropertyChange(key: name, canonical: canonical, value: replacement)
        let updated = try apply(edit, replacing: previous, document: document)
        try validate(updated, edit: edit)
        return updated
    }

    private static func propertyName(_ key: String) throws -> String {
        let name = key.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, !key.contains(where: \.isNewline), !key.contains("\0") else {
            throw NotePropertyError.invalidKey
        }
        return name
    }

    private func apply(_ edit: PropertyChange, replacing previous: NoteProperty?,
                       document: MarkdownDocument) throws -> String {
        guard let previous else {
            let key = try NoteValue.encodedKey(edit.writeKey)
            return document.yaml + key + ": " + (edit.value?.encoded ?? "") + document.newline
        }
        let next = properties.values.map(\.line).filter { $0 > previous.line }.min()
        let slice = try PropertySlice(document.yaml, original: previous, next: next)
        return try slice.replacing(edit)
    }

    private func validate(_ yaml: String, edit: PropertyChange) throws {
        let result = try NoteHeader(yaml)
        let changed = result.properties[edit.canonical]
        guard edit.value?.matches(changed) ?? (changed == nil) else {
            throw NotePropertyError.unsafeReplacement
        }
        guard others(except: edit.canonical) == result.others(except: edit.canonical) else {
            throw NotePropertyError.unsafeReplacement
        }
    }

    private func others(except key: String) -> [String: [String]?] {
        properties.filter { $0.key != key }.mapValues(\.items)
    }
}

private struct PropertyChange {
    let key: String
    let canonical: String
    let value: NoteValue?

    private var requiresCanonicalKey: Bool {
        ["type", "title", "_archived", "_favorite", "_favorite_index", "_icon", "_order",
         "_sidebar_label", "_sort", "_width", "_organized"].contains(canonical)
    }

    var writeKey: String {
        requiresCanonicalKey || ["status", "tags"].contains(canonical) ? canonical : key
    }

    func existingKey(name: String, raw: String) -> String {
        requiresCanonicalKey && name != canonical ? canonical : raw
    }
}

/// Locate just one top-level property using the YAML parser's line marks.
/// Preserve the exact bytes before and after the edit, including adjacent comments.
private struct PropertySlice {
    private let prefix: Substring
    private let suffix: Substring
    private let first: String
    private let name: String
    private let newline: String

    init(_ yaml: String, original: NoteProperty, next: Int?) throws {
        let lines = yaml.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        let start = original.line
        let end = next ?? (lines.count - 1)
        guard start < end, lines.indices.contains(end) else { throw NotePropertyError.unsafeReplacement }
        var stop = end
        while stop > start + 1 && Self.trailing(lines[stop - 1], block: original.block) { stop -= 1 }
        let continuation = lines[(start + 1)..<stop]
        if !original.block && continuation.contains(where: Self.hasComment) {
            throw NotePropertyError.unsafeReplacement
        }
        first = String(lines[start])
        name = original.name
        prefix = yaml[..<lines[start].startIndex]
        suffix = yaml[lines[stop].startIndex...]
        newline = String(yaml[lines[start].endIndex..<lines[start + 1].startIndex])
    }

    func replacing(_ edit: PropertyChange) throws -> String {
        let pair = try Self.split(first)
        let rawValue = pair.value.trimmingCharacters(in: .whitespaces)
        guard !["&", "*", "!"].contains(rawValue.prefix(1)) else { throw NotePropertyError.unsafeReplacement }
        let comment = Self.comment(pair.value)
        guard let replacement = edit.value else {
            let kept = comment.isEmpty ? "" : comment.trimmingCharacters(in: .whitespaces) + newline
            return String(prefix) + kept + String(suffix)
        }
        let key = edit.existingKey(name: name, raw: pair.key)
        let spaces = pair.value.prefix(while: \.isWhitespace)
        let padding = spaces.isEmpty ? " " : String(spaces)
        let changed = key + ":" + padding + replacement.encoded + comment + newline
        return String(prefix) + changed + String(suffix)
    }

    private static func trailing(_ line: Substring, block: Bool) -> Bool {
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        if block { return line.hasPrefix("#") }
        return trimmed.isEmpty || trimmed.hasPrefix("#")
    }

    private static func split(_ line: String) throws -> (key: String, value: String) {
        let pattern = #"^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^"'].*?)\s*:(?=\s|$)"#
        guard let range = line.range(of: pattern, options: .regularExpression) else {
            throw NotePropertyError.unsafeReplacement
        }
        return (String(line[range].dropLast()), String(line[range.upperBound...]))
    }

    private static func hasComment(_ line: Substring) -> Bool {
        line.hasPrefix("#") || !comment(String(line)).isEmpty
    }

    private static func comment(_ value: String) -> String {
        guard value.contains("#") else { return "" }
        let pattern = #""(?:\\.|[^"\\])*"|'(?:''|[^'])*'|(\s+#.*$)"#
        guard let expression = try? NSRegularExpression(pattern: pattern) else { return "" }
        let matches = expression.matches(in: value, range: NSRange(value.startIndex..., in: value))
        guard let last = matches.last, let range = Range(last.range(at: 1), in: value) else { return "" }
        return String(value[range])
    }
}
