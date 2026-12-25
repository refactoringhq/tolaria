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

    func lineEdit(_ selected: MarkdownSelection) -> MarkdownEdit {
        let selection = selected.range
        let source = selected.content.base as NSString
        let range = source.lineRange(for: selection)
        let content = source.substring(with: range)
        let lines = content.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline)
        let result = formattedLines(lines)
        let delta = result.utf16.count - range.length
        let position = max(0, selection.location - range.location + delta)
        let caret = NSRange(location: min(position, result.utf16.count), length: 0)
        let span = NSRange(location: 0, length: result.utf16.count)
        return MarkdownEdit(range, result, selecting: selection.length == 0 ? caret : span)
    }

    private func formattedLines(_ lines: [Substring]) -> String {
        var result = ""
        for (index, line) in lines.enumerated() {
            if !line.isEmpty || lines.count == 1 {
                result += lineWithPrefix(line, number: index + 1)
            }
            if line.endIndex < line.base.endIndex {
                result.append(line.base[line.endIndex])
            }
        }
        return result
    }

    private func lineWithPrefix(_ line: Substring, number: Int) -> String {
        if self == .indent { return "  " + String(line) }
        if self == .outdent { return reducedIndent(line) }
        let spaces = line.prefix(while: { $0 == " " || $0 == "\t" })
        let text = line.dropFirst(spaces.count)
        let existing = Self.marker(in: text)
        let marker = prefix(lineNumber: number)
        let remove = existing == marker || sameListType(existing)
        return String(spaces) + (remove ? "" : marker) + text.dropFirst(existing.count)
    }

    private func reducedIndent(_ line: Substring) -> String {
        if line.hasPrefix("  ") { return String(line.dropFirst(2)) }
        if line.hasPrefix("\t") || line.hasPrefix(" ") { return String(line.dropFirst()) }
        return String(line)
    }

    private static func marker(in text: Substring) -> String {
        let pattern = #"^(?:#{1,6}|>|[-+*](?: \[[ xX]\])?|[0-9]{1,9}[.)]) "#
        guard let range = text.range(of: pattern, options: .regularExpression) else { return "" }
        return String(text[range])
    }

    private func sameListType(_ existing: String) -> Bool {
        if self == .taskList { return existing.contains("[") }
        if self == .orderedList { return existing.first?.isNumber == true }
        return self == .bulletList && ["* ", "+ "].contains(existing)
    }

    func block(_ selection: MarkdownSelection) -> MarkdownEdit {
        blockParts(selection.content).spaced(around: selection).inserting(at: selection.range)
    }

    func slashBlock(at range: NSRange) -> MarkdownEdit {
        blockParts("").inserting(at: range)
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
        default: return BlockParts(prefix: "---", content: "", suffix: "")
        }
    }

    private func fencedBlock(_ selected: Substring) -> BlockParts {
        var fence = "```"
        while selected.contains(fence) { fence.append("`") }
        return BlockParts(prefix: "\(fence)text\n", content: String(selected), suffix: "\n\(fence)")
    }
}
