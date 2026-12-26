import Foundation

struct MarkdownTableCell {
    private let raw: String
    private let original: String
    var value: String

    init(_ raw: String = "  ") {
        let trimmed = raw.trimmingCharacters(in: .whitespaces)
        let literal = trimmed.replacingOccurrences(of: "\\|", with: "|")
        let decoded = literal.replacingOccurrences(
            of: #"(?i)<br\s*/?>"#, with: "\n", options: .regularExpression
        )
        self.raw = raw
        original = decoded
        value = decoded
    }

    var source: String {
        if value.utf8.elementsEqual(original.utf8) { return raw }
        let text = value.replacingOccurrences(of: "|", with: "\\|")
        let lines = text.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        let escaped = lines.joined(separator: "<br>")
        if original.isEmpty { return " " + escaped + " " }
        let prefix = raw.prefix(while: \.isWhitespace)
        let suffix = raw.reversed().prefix(while: \.isWhitespace).reversed()
        return String(prefix) + escaped + String(suffix)
    }
}

struct MarkdownTableRow {
    private let prefix: String
    private let suffix: String
    let ending: String
    var cells: [MarkdownTableCell]

    init?(line: BlockLine) {
        guard line.eligible, line.body.contains("|") else { return nil }
        let trimmed = line.body.trimmingCharacters(in: .whitespaces)
        let leading = trimmed.hasPrefix("|")
        let trailing = trimmed.hasSuffix("|") && !trimmed.hasSuffix("\\|")
        let inner = trimmed.dropFirst(leading ? 1 : 0).dropLast(trailing ? 1 : 0)
        let parts = Self.split(inner)
        guard parts.count >= 2 else { return nil }
        prefix = line.indent + (leading ? "|" : "")
        suffix = (trailing ? "|" : "") + line.body.dropFirst(trimmed.count)
        cells = parts.map(MarkdownTableCell.init)
        ending = line.ending
    }

    init(line: BlockLine, width: Int) {
        prefix = line.indent + "|"
        suffix = "|"
        cells = Array(repeating: MarkdownTableCell(), count: width)
        ending = line.ending
    }

    private static func split(_ text: Substring) -> [String] {
        var result: [String] = []
        var cell = ""
        var escaped = false
        for character in text {
            if character == "|", !escaped {
                result.append(cell)
                cell = ""
            } else {
                cell.append(character)
            }
            escaped = character == "\\" && !escaped
        }
        result.append(cell)
        return result
    }

    var source: String { prefix + cells.map(\.source).joined(separator: "|") + suffix }

    func contentRanges(startingAt offset: Int) -> [NSRange] {
        var cursor = offset + prefix.utf16.count
        return cells.map { cell in
            let raw = cell.source
            let start = cursor + raw.prefix(while: \.isWhitespace).utf16.count
            let length = raw.trimmingCharacters(in: .whitespaces).utf16.count
            cursor += raw.utf16.count + 1
            return NSRange(location: start, length: length)
        }
    }

    func column(at index: Int) -> Int {
        var position = prefix.utf16.count
        for (offset, cell) in cells.enumerated() {
            position += cell.source.utf16.count + 1
            if position > index { return offset }
        }
        return max(0, cells.count - 1)
    }
}
