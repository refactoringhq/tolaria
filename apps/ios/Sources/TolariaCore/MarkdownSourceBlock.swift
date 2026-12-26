import Foundation

struct BlockFence {
    let line: BlockLine
    let marker: String
    let language: String
    let metadata: String

    init?(_ line: BlockLine) {
        guard line.eligible, let first = line.body.first else { return nil }
        let text = line.body.trimmingCharacters(in: .whitespaces)
        if text == "$$" {
            marker = text
        } else {
            guard first == "`" || first == "~" else { return nil }
            let run = text.prefix(while: { $0 == first })
            guard run.count >= 3 else { return nil }
            marker = String(run)
        }
        let info = text.dropFirst(marker.count).drop(while: \.isWhitespace)
        guard marker.first != "`" || !info.contains("`") else { return nil }
        language = String(info.prefix(while: { !$0.isWhitespace }))
        metadata = String(info.dropFirst(language.count).drop(while: \.isWhitespace))
        self.line = line
    }

    var kind: MarkdownSourceBlock.Kind {
        if marker == "$$" { return .math }
        if language.lowercased() == "tldraw" { return .whiteboard }
        return language.lowercased() == "mermaid" ? .mermaid : .code
    }

    func end(in lines: [BlockLine], after index: Int) -> Int {
        lines[(index + 1)...].firstIndex(where: isClosingLine) ?? lines.endIndex
    }

    private func isClosingLine(_ candidate: BlockLine) -> Bool {
        guard candidate.eligible else { return false }
        let run = candidate.body.trimmingCharacters(in: .whitespaces)
        if kind == .math { return run == marker }
        return run.count >= marker.count && run.allSatisfy { $0 == marker.first }
    }

    func markerAfterReplacement(in body: String) -> String {
        guard body.contains(marker), let character = marker.first else { return marker }
        let lengths = BlockLine.lines(body).filter(isClosingLine).map { $0.body.prefix { $0 == character }.count }
        guard let longest = lengths.max() else { return marker }
        return String(repeating: character, count: longest + 1)
    }

    func safeMarker(for content: String) -> String {
        guard kind != .math, let character = marker.first else { return marker }
        var count = marker.count
        var run = 0
        for item in content {
            run = item == character ? run + 1 : 0
            count = max(count, run + 1)
        }
        return String(repeating: character, count: count)
    }
}

struct MarkdownSourceBlock: Identifiable {
    enum Kind { case code, mermaid, math, whiteboard }

    let id = UUID()
    let range: NSRange
    let kind: Kind
    var language: String
    var metadata: String
    var content: String

    private let fence: BlockFence
    private let inner: [BlockLine]
    private let ending: BlockLine
    private let original: String

    init?(fence: BlockFence, lines: ArraySlice<BlockLine>) {
        guard let last = lines.last else { return nil }
        let start = fence.line
        let body = Array(lines.dropFirst().dropLast())
        let source = body.map { line in
            line.raw.hasPrefix(start.indent) ? String(line.raw.dropFirst(start.indent.count)) : line.raw
        }.joined(separator: "\n")
        range = start.range(through: last)
        kind = fence.kind
        language = fence.language
        metadata = fence.metadata
        content = source
        original = source
        inner = body
        ending = last
        self.fence = fence
    }

    var bodyRange: NSRange {
        let start = fence.line
        let offset = start.offset + start.raw.utf16.count + start.ending.utf16.count
        return NSRange(location: offset, length: ending.offset - offset)
    }

    /// Keep the exact indentation and line endings of every untouched line.
    /// The caller validates that edits are descending and inside the body.
    func widened(for edits: ArraySlice<MarkdownEdit>, in source: String) -> MarkdownEdit? {
        guard let first = edits.last else { return nil }
        let span = bodyRange
        let body = NSMutableString(string: (source as NSString).substring(with: span))
        for edit in edits {
            let start = edit.range.location - span.location
            body.replaceCharacters(in: NSRange(location: start, length: edit.range.length), with: edit.replacement)
        }
        let marker = fence.markerAfterReplacement(in: body as String)
        guard marker != fence.marker else { return nil }
        let prefix = opening(marker) + fence.line.ending
        let caret = prefix.utf16.count + first.selection.location - span.location
        return MarkdownEdit(range, prefix + (body as String) + closing(marker),
                            selecting: NSRange(location: caret, length: 0))
    }

    var rendered: String? {
        guard valid else { return nil }
        let unchanged = content.utf8.elementsEqual(original.utf8)
        let marker = unchanged ? fence.marker : fence.safeMarker(for: content)
        let body = unchanged ? inner.map { $0.raw + $0.ending }.joined() : editedBody
        return opening(marker) + fence.line.ending + body + closing(marker)
    }

    private var valid: Bool {
        if kind == .math {
            return !BlockLine.lines(content).contains { $0.raw.trimmingCharacters(in: .whitespaces) == "$$" }
        }
        guard !language.contains(where: \.isWhitespace), !metadata.contains(where: \.isNewline) else { return false }
        guard !language.isEmpty || metadata.isEmpty else { return false }
        guard kind == .whiteboard || language.lowercased() != "tldraw" else { return false }
        return fence.marker.first != "`" || !(language + metadata).contains("`")
    }

    private var editedBody: String {
        let start = fence.line
        return BlockLine.lines(content).map { line in
            start.indent + line.raw + start.ending
        }.joined()
    }

    private func opening(_ marker: String) -> String {
        let start = fence.line
        let name = kind == .code ? language : fence.language
        if name.utf8.elementsEqual(fence.language.utf8), metadata.utf8.elementsEqual(fence.metadata.utf8) {
            return start.indent + marker + String(start.body.dropFirst(fence.marker.count))
        }
        if kind == .whiteboard { return whiteboardOpening(marker) }
        let info = [name, metadata].filter { !$0.isEmpty }.joined(separator: " ")
        return start.indent + marker + info
    }

    private func whiteboardOpening(_ marker: String) -> String {
        let afterFence = String(fence.line.body.dropFirst(fence.marker.count))
        let prefix = fence.line.indent + marker
        guard !fence.metadata.isEmpty,
              let range = afterFence.range(of: fence.metadata, options: [.backwards, .literal]) else {
            return prefix + afterFence + " " + metadata
        }
        return prefix + afterFence.replacingCharacters(in: range, with: metadata)
    }

    private func closing(_ marker: String) -> String {
        let current = ending.body.prefix(while: { $0 == marker.first })
        guard marker.count > current.count else { return ending.raw }
        return ending.indent + marker + String(ending.body.dropFirst(current.count))
    }
}
