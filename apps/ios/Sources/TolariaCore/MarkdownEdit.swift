import Foundation

/// A change against one revision. Offsets are UTF-16 to match UITextInput.
struct MarkdownEdit: Equatable {
    let range: NSRange
    let replacement: String
    let selection: NSRange

    init(_ range: NSRange, _ replacement: String, selecting localRange: NSRange? = nil) {
        self.range = range
        self.replacement = replacement
        let local = localRange ?? NSRange(location: replacement.utf16.count, length: 0)
        selection = NSRange(location: range.location + local.location, length: local.length)
    }

    func applying(to text: String) -> String {
        guard let bounds = Range(range, in: text) else { return text }
        return text.replacingCharacters(in: bounds, with: replacement)
    }

    static func toggleTask(in text: String, at index: Int) -> MarkdownEdit? {
        guard let task = MarkdownSyntax.tokens(in: text).first(where: {
            if case .task = $0.kind { return NSLocationInRange(index, $0.range) }
            return false
        }) else { return nil }
        return MarkdownEdit(task.content, task.kind == .task(true) ? " " : "x")
    }

    static func slash(in text: String, at index: Int) -> (query: String, range: NSRange)? {
        let source = text as NSString
        guard index >= 0, index <= source.length else { return nil }
        let start = source.lineRange(for: NSRange(location: index, length: 0)).location
        let range = NSRange(location: start, length: index - start)
        guard (1...49).contains(range.length), let selected = MarkdownSelection(range, in: text) else { return nil }
        let prefix = selected.content
        guard prefix.first == "/", prefix.dropFirst().allSatisfy(isQueryCharacter) else { return nil }
        guard !selected.startsInFence else { return nil }
        return (String(prefix.dropFirst()), range)
    }

    private static func isQueryCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber || " _-".contains(character)
    }
}

/// Validated text and corresponding UIKit offsets from the same document revision.
struct MarkdownSelection {
    let content: Substring
    let range: NSRange

    init?(_ range: NSRange, in text: String) {
        guard let bounds = Range(range, in: text) else { return nil }
        self.range = range
        content = text[bounds]
    }

    var before: Substring { content.base[..<content.startIndex] }
    var after: Substring { content.base[content.endIndex...] }

    var startsInFence: Bool {
        MarkdownSyntax.tokens(in: content.base).contains {
            $0.kind == .fence && NSLocationInRange(range.location, $0.range)
        }
    }

    func toggling(_ mark: MarkdownDelimiter) -> MarkdownEdit {
        if mark == .code, !content.contains(where: \.isNewline) { return InlineCode.toggle(self) }
        if mark == .strong || mark == .emphasis {
            return emphasisSelection().togglePair(mark)
        }
        return togglePair(mark)
    }

    private func emphasisSelection() -> MarkdownSelection {
        guard let start = content.firstIndex(where: { !$0.isWhitespace }),
              let end = content.lastIndex(where: { !$0.isWhitespace }) else { return self }
        let source = content.base
        let bounds = NSRange(start..<source.index(after: end), in: source)
        let trimmed = MarkdownSelection(bounds, in: source) ?? self
        guard source[start] == "*", source[end] == "*" else { return trimmed }
        let wrapper = MarkdownSyntax.tokens(in: source).first { $0.selectsEmphasis(bounds) }
        return wrapper.flatMap { MarkdownSelection($0.content, in: source) } ?? trimmed
    }

    private func togglePair(_ mark: MarkdownDelimiter) -> MarkdownEdit {
        let markerWidth = mark.rawValue.utf16.count
        let wrapped = mark.rawValue + content + mark.end
        if wrappedIn(mark) {
            let outer = NSRange(location: range.location - markerWidth, length: range.length + markerWidth * 2)
            return MarkdownEdit(outer, String(content), selecting: NSRange(location: 0, length: range.length))
        }
        if let position = exitPosition(for: mark) {
            return MarkdownEdit(NSRange(location: position, length: 0), "")
        }
        let cursor = NSRange(location: markerWidth, length: range.length)
        return MarkdownEdit(range, String(wrapped), selecting: cursor)
    }

    private func wrappedIn(_ mark: MarkdownDelimiter) -> Bool {
        guard before.hasSuffix(mark.rawValue), after.hasPrefix(mark.end) else { return false }
        // A single star on each edge of bold text adds emphasis. Only a
        // triple pair already has both traits, including an empty typing pair.
        guard mark == .emphasis, before.hasSuffix("**"), after.hasPrefix("**") else { return true }
        return before.hasSuffix("***") && after.hasPrefix("***")
    }

    private func exitPosition(for mark: MarkdownDelimiter) -> Int? {
        guard content.isEmpty, mark.style != nil,
              before.hasSuffix(mark.rawValue) || after.hasPrefix(mark.end) else { return nil }
        for token in MarkdownSyntax.tokens(in: content.base) where mark.matches(token.kind) {
            if range.location == NSMaxRange(token.content) { return NSMaxRange(token.range) }
            if range.location == token.content.location { return token.range.location }
        }
        return nil
    }

    func sourceInline(_ mark: MarkdownDelimiter, placeholder: MarkdownPlaceholder) -> MarkdownEdit {
        if !content.isEmpty { return MarkdownEdit(range, mark.rawValue + content + mark.end) }
        if mark == .wikilink { return MarkdownEdit(range, mark.rawValue) }
        let target = NSRange(location: mark.rawValue.utf16.count, length: placeholder.text.utf16.count)
        return MarkdownEdit(range, mark.rawValue + placeholder.text + mark.end, selecting: target)
    }

    func addingLink() -> MarkdownEdit {
        let label = MarkdownLinkLabel(raw: String(content)).escaped
        let address = "https://"
        let target = NSRange(location: label.utf16.count + 3, length: address.utf16.count)
        let marker = label.isEmpty ? NSRange(location: 1, length: 0) : target
        return MarkdownEdit(range, "[\(label)](\(address))", selecting: marker)
    }
}

/// Template content and the escaped form used inside Markdown link labels.
struct MarkdownPlaceholder: ExpressibleByStringLiteral {
    let text: String
    var linkLabel: String { MarkdownLinkLabel(raw: text).escaped }

    init(_ text: String) { self.text = text }
    init(stringLiteral value: String) { self.init(value) }
}

enum MarkdownDelimiter: String {
    case strong = "**"
    case emphasis = "*"
    case deletion = "~~"
    case code = "`"
    case highlight = "=="
    case wikilink = "[["

    var end: String { self == .wikilink ? "]]" : rawValue }

    private static let styles: [Self: MarkdownToken.Kind] = [
        .strong: .bold, .emphasis: .italic, .deletion: .strike, .code: .code, .highlight: .highlight
    ]

    var style: MarkdownToken.Kind? { Self.styles[self] }

    func matches(_ kind: MarkdownToken.Kind) -> Bool {
        if kind == .boldItalic { return self == .strong || self == .emphasis }
        return kind == style
    }
}

enum MarkdownAction: String, CaseIterable {
    case bold, italic, strikethrough, code, highlight, link, wikilink
    case paragraph, heading1, heading2, heading3, heading4, heading5, heading6
    case bulletList, orderedList, taskList, indent, outdent, quote
    case divider, codeBlock, mathBlock, mermaid, whiteboard, table

    static let headings: [Self] = [.heading1, .heading2, .heading3, .heading4, .heading5, .heading6]
    static let lists: [Self] = [.bulletList, .orderedList, .taskList]
    static let blocks: [Self] = [.divider, .codeBlock, .mathBlock, .mermaid, .whiteboard, .table]
    static let slashOptions = [Self.paragraph] + headings + lists + [.quote, .codeBlock, .divider, .table, .mathBlock]

    func edit(
        in text: String, selection: NSRange, sourceMode: Bool = false, placeholder: MarkdownPlaceholder = ""
    ) -> MarkdownEdit {
        guard let selected = MarkdownSelection(selection, in: text) else { return MarkdownEdit(NSRange(), "") }
        if sourceMode { return sourceEdit(selected, placeholder: placeholder) }
        if let inline = inlineEdit(selected) { return inline }
        return Self.blocks.contains(self) ? block(selected) : lineEdit(selected, sourceMode: sourceMode)
    }

    private func sourceEdit(_ selected: MarkdownSelection, placeholder: MarkdownPlaceholder) -> MarkdownEdit {
        if let delimiter = Self.delimiters[self] {
            return selected.sourceInline(delimiter, placeholder: placeholder)
        }
        if self == .link {
            guard selected.content.isEmpty else { return selected.addingLink() }
            let label = placeholder.linkLabel
            let target = NSRange(location: 1, length: label.utf16.count)
            return MarkdownEdit(selected.range, "[\(label)](https://)", selecting: target)
        }
        guard Self.blocks.contains(self) else { return lineEdit(selected, sourceMode: true) }
        let edit = block(selected, placeholder: placeholder.text)
        return selected.content.isEmpty ? edit : MarkdownEdit(edit.range, edit.replacement)
    }

    private func inlineEdit(_ selected: MarkdownSelection) -> MarkdownEdit? {
        if let delimiter = Self.delimiters[self] { return selected.toggling(delimiter) }
        return self == .link ? selected.addingLink() : nil
    }

    func slashEdit(in text: String, range: NSRange) -> MarkdownEdit {
        guard MarkdownSelection(range, in: text) != nil else { return MarkdownEdit(NSRange(), "") }
        if Self.blocks.contains(self) { return slashBlock(at: range) }
        return MarkdownEdit(range, prefix(lineNumber: 1))
    }

    private static let delimiters: [Self: MarkdownDelimiter] = [
        .bold: .strong, .italic: .emphasis, .strikethrough: .deletion,
        .code: .code, .highlight: .highlight, .wikilink: .wikilink
    ]
}
