import Foundation

private struct BlockParts {
    let prefix: String
    let content: String
    let suffix: String

    func inserting(at range: NSRange) -> MarkdownEdit {
        let target = NSRange(location: prefix.utf16.count, length: content.utf16.count)
        return MarkdownEdit(range, prefix + content + suffix, selecting: target)
    }

    func spaced(around selection: MarkdownSelection) -> BlockParts {
        let before = separator(selection.before.suffix(2).reversed())
        let after = separator(selection.after.prefix(2))
        return BlockParts(prefix: before + prefix, content: content, suffix: suffix + after)
    }

    private func separator(_ edge: some Collection<Character>) -> String {
        guard !edge.isEmpty else { return "" }
        return String(repeating: "\n", count: 2 - edge.prefix(while: \.isNewline).count)
    }
}

extension MarkdownAction {
    func prefix(lineNumber: Int) -> String {
        if let index = Self.headings.firstIndex(of: self) {
            return String(repeating: "#", count: index + 1) + " "
        }
        let markers: [Self: String] = [
            .quote: "> ", .bulletList: "- ", .taskList: "- [ ] ", .orderedList: "\(lineNumber). "
        ]
        return markers[self, default: ""]
    }

    func lineEdit(_ selected: MarkdownSelection, sourceMode: Bool) -> MarkdownEdit {
        let selection = selected.range
        let source = selected.content.base as NSString
        var start = 0
        var end = 0
        var next = 0
        source.getLineStart(&start, end: &next, contentsEnd: &end, for: selection)
        var range = NSRange(location: start, length: end - start)
        let content = source.substring(with: range)
        let lines = content.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline).map(FormatLine.init)
        var result = formattedLines(lines, sourceMode: sourceMode)
        if sourceMode { return MarkdownEdit(range, result) }
        let delta = result.utf16.count - range.length
        let position = max(0, selection.location - start + delta)
        let caret = NSRange(location: min(position, result.utf16.count), length: 0)
        let span = NSRange(location: 0, length: result.utf16.count)
        if let parent = movingParent(in: lines) {
            let tail = descendants(of: parent, in: source, from: next)
            result += source.substring(with: NSRange(location: end, length: next - end)) + tail.text
            range.length = tail.end - start
        }
        return MarkdownEdit(range, result, selecting: selection.length == 0 ? caret : span)
    }

    /// The selection can end inside a subtree. Carry every remaining descendant
    /// of its shallowest moving parent, stopping at an unrelated paragraph.
    private func movingParent(in lines: [FormatLine]) -> FormatLine? {
        guard changesIndentation else { return nil }
        let moving = lines.reversed().prefix { $0.isList && (self == .indent || $0.depth > 0) }
        return moving.min { $0.depth < $1.depth }
    }

    /// Moving a rich list item carries its subtree, including continuation
    /// lines. Keep the caret and selection anchored to the original rows.
    private func descendants(of parent: FormatLine, in source: NSString, from start: Int) -> (text: String, end: Int) {
        var offset = start
        var end = start
        var result = ""
        while offset < source.length {
            let range = source.lineRange(for: NSRange(location: offset, length: 0))
            let row = FormatLine(source.substring(with: range)[...])
            offset = NSMaxRange(range)
            if row.blank { continue }
            // Cross a blank gap only for another nested item. Leave unrelated
            // paragraphs and trailing separators outside the replacement.
            guard row.depth > parent.depth, range.location == end || row.isList else { break }
            result += source.substring(with: NSRange(location: end, length: range.location - end))
            result += indentation(row)
            end = offset
        }
        return (result, end)
    }

    private func formattedLines(_ lines: [FormatLine], sourceMode: Bool) -> String {
        if sourceMode {
            return lines.enumerated().map { index, line in
                sourceLine(line, number: index + 1) + line.separator
            }.joined()
        }
        let filled = lines.filter { !$0.blank }
        let remove = !filled.isEmpty && filled.allSatisfy { $0.matches(self) }
        var result = ""
        var number = 1
        for line in lines {
            if lines.count == 1 || !line.blank {
                result += lineWithPrefix(line, number: number, remove: remove)
                number += 1
            } else {
                result += line.raw
            }
            result += line.separator
        }
        return result
    }

    private var changesIndentation: Bool { self == .indent || self == .outdent }

    private func sourceLine(_ line: FormatLine, number: Int) -> String {
        if changesIndentation { return indentation(line) }
        let marker = prefix(lineNumber: number)
        if line.blank { return marker }
        if self == .orderedList {
            return marker + (line.matches(self) ? line.spaces + line.payload : String(line.raw))
        }
        if line.matches(self) { return String(line.raw) }
        if Self.headings.contains(self), line.marker.first == "#" { return marker + line.payload }
        return marker + line.raw
    }

    private func lineWithPrefix(_ line: FormatLine, number: Int, remove: Bool) -> String {
        if changesIndentation { return indentation(line) }
        if remove { return line.spaces + line.payload }
        if self == .orderedList { return line.spaces + prefix(lineNumber: number) + line.payload }
        if line.matches(self) { return String(line.raw) }
        let content = self == .quote ? line.text : line.payload
        return line.spaces + prefix(lineNumber: number) + content
    }

    private func indentation(_ line: FormatLine) -> String {
        if self == .indent { return "  " + line.raw }
        if line.spaces.hasPrefix("  ") { return String(line.raw.dropFirst(2)) }
        if !line.spaces.isEmpty { return String(line.raw.dropFirst()) }
        return String(line.raw)
    }

    func block(_ selection: MarkdownSelection, placeholder: String = "") -> MarkdownEdit {
        let fill = self == .codeBlock && selection.content.isEmpty ? placeholder[...] : selection.content
        return blockParts(fill).spaced(around: selection).inserting(at: selection.range)
    }

    func slashBlock(at selection: MarkdownSelection) -> MarkdownEdit {
        let indent = String(selection.before.reversed().prefix { $0 == " " })
        let range = NSRange(location: selection.range.location - indent.count,
                            length: selection.range.length + indent.count)
        let line = MarkdownSelection(range, in: selection.content.base) ?? selection
        let parts = blockParts("")
        let aligned = BlockParts(prefix: indent + parts.prefix, content: parts.content, suffix: parts.suffix)
        return aligned.spaced(around: line).inserting(at: line.range)
    }

    private func blockParts(_ selected: Substring) -> BlockParts {
        switch self {
        case .codeBlock: return fencedBlock(selected)
        case .mathBlock:
            let latex = selected.isEmpty ? "\\sqrt{a^2 + b^2}" : String(selected)
            return BlockParts(prefix: "$$\n", content: latex, suffix: "\n$$")
        case .mermaid:
            let diagram = selected.isEmpty ? "flowchart TD\n  A --> B" : String(selected)
            return BlockParts(prefix: "```mermaid\n", content: diagram, suffix: "\n```")
        case .table: return BlockParts(prefix: "| ", content: "A", suffix: " | B |\n| --- | --- |\n|   |   |")
        case .whiteboard:
            let board = "```tldraw id=\"\(UUID().uuidString)\" height=\"520\"\n{}\n```"
            return BlockParts(prefix: board, content: "", suffix: "")
        // A leading --- opens YAML frontmatter in a note without a header.
        default: return BlockParts(prefix: "***", content: "", suffix: "")
        }
    }

    private func fencedBlock(_ selected: Substring) -> BlockParts {
        var fence = "```"
        while selected.contains(fence) { fence.append("`") }
        return BlockParts(prefix: "\(fence)text\n", content: String(selected), suffix: "\n\(fence)")
    }
}

private struct FormatLine {
    let raw: Substring
    let spaces: String
    let text: Substring
    let marker: String

    init(_ raw: Substring) {
        self.raw = raw
        spaces = String(raw.prefix(while: { $0 == " " || $0 == "\t" }))
        text = raw.dropFirst(spaces.count)
        let pattern = #"^(?:#{1,6}|>|[-+*](?: \[[ xX]\])?|[0-9]{1,9}[.)]) "#
        if let range = text.range(of: pattern, options: .regularExpression) {
            marker = String(text[range])
        } else {
            marker = ""
        }
    }

    var depth: Int { spaces.replacingOccurrences(of: "\t", with: "  ").count }
    var blank: Bool { text.isEmpty || text.first?.isNewline == true }
    var payload: Substring { text.dropFirst(marker.count) }
    var isList: Bool {
        if !marker.isEmpty { return MarkdownAction.lists.contains(where: matches) }
        // Recognize a tab separator without rewriting it or changing other formatting commands.
        return text.range(of: #"^(?:[-+*]|[0-9]{1,9}[.)])\t"#, options: .regularExpression) != nil
    }

    var separator: String {
        raw.endIndex < raw.base.endIndex ? String(raw.base[raw.endIndex]) : ""
    }

    func matches(_ action: MarkdownAction) -> Bool {
        switch action {
        case .taskList: return marker.contains("[")
        case .orderedList: return marker.first?.isNumber == true
        case .bulletList: return ["- ", "* ", "+ "].contains(marker)
        default: return marker == action.prefix(lineNumber: 1)
        }
    }
}
