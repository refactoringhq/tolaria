import Foundation
import Yams

/// Yams positions use Unicode scalar columns. The editor uses UTF-16 offsets in the original file.
struct LinkQuoting {
    private let ranges: [NSRange]

    init(_ note: Note) {
        let document = MarkdownDocument(note.source)
        guard !document.yaml.isEmpty, let root = try? Yams.compose(yaml: document.yaml) else {
            ranges = []
            return
        }
        let start = note.source.utf16.count - document.body.utf16.count
        let header = note.source.prefix { !$0.isNewline }
        let prefix = header.utf16.count + document.newline.utf16.count
        let lines = document.yaml.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        let source = note.source as NSString
        ranges = Self.quoted(root).compactMap { mark in
            guard lines.indices.contains(mark.line - 1) else { return nil }
            let line = lines[mark.line - 1]
            let column = line.unicodeScalars.prefix(mark.column - 1).endIndex
            let offset = prefix + document.yaml[..<column].utf16.count
            return Self.extent(in: source, at: offset, limit: start)
        }
    }

    private static func quoted(_ node: Node) -> [Mark] {
        if let values = node.mapping { return values.flatMap { quoted($0.1) } }
        if let elements = node.sequence { return elements.flatMap(quoted) }
        guard node.scalar?.style == .singleQuoted, let mark = node.mark else { return [] }
        return [mark]
    }

    private static func extent(in text: NSString, at position: Int, limit: Int) -> NSRange? {
        var index = position + 1
        while index < limit {
            if text.character(at: index) != 39 {
                index += 1
            } else if index + 1 < limit && text.character(at: index + 1) == 39 {
                index += 2
            } else {
                return NSRange(location: position, length: index - position + 1)
            }
        }
        return nil
    }

    func encode(_ link: String, at offset: Int) -> String {
        guard ranges.contains(where: { NSLocationInRange(offset, $0) }) else { return link }
        return link.replacingOccurrences(of: "'", with: "''")
    }
}
