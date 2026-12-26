import Foundation

enum WhiteboardAttribute: String { case width, height, id }

extension MarkdownSourceBlock {
    func boardAttribute(_ attribute: WhiteboardAttribute) -> String? {
        guard let range = boardValueRange(attribute) else { return nil }
        return String(metadata[range])
    }

    mutating func setBoardAttribute(_ attribute: WhiteboardAttribute, to value: String) {
        guard kind == .whiteboard, attribute != .id, isDimension(value) else { return }
        if let range = boardValueRange(attribute) {
            let previous = metadata[..<range.lowerBound].last
            let quoted = previous == "'" || previous == "\""
            metadata.replaceSubrange(range, with: value.isEmpty && !quoted ? "\"\"" : value)
        } else if !value.isEmpty {
            let separator = metadata.isEmpty ? "" : " "
            metadata += separator + attribute.rawValue + "=\"" + value + "\""
        }
    }

    private func isDimension(_ value: String) -> Bool {
        value.utf8.count <= 64 && value.allSatisfy { $0.isNumber || ".%abcdefghijklmnopqrstuvwxyz".contains($0) }
    }

    private func boardValueRange(_ attribute: WhiteboardAttribute) -> Range<String.Index>? {
        let pattern = #"(?<!\S)([A-Za-z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))"#
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return nil }
        let matches = regex.matches(in: metadata, range: NSRange(metadata.startIndex..., in: metadata))
        for match in matches {
            guard let name = Range(match.range(at: 1), in: metadata), metadata[name] == attribute.rawValue else {
                continue
            }
            return (2...4).compactMap { Range(match.range(at: $0), in: metadata) }.first
        }
        return nil
    }
}
