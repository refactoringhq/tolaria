import Foundation

/// A collapsed UTF-16 caret in a single text block. Retaining the source lets a
/// delayed tap reject an edit even when a replacement left the caret in place.
struct MarkdownCompletion: Equatable {
    enum Trigger: String {
        case wiki = "[[", media = "![[", tag = "#", person = "@", emoji = ":", slash = "/"
    }

    let trigger: Trigger
    let query: String
    private let range: NSRange
    private let snapshot: String
    private let caret: NSRange

    init?(
        in text: String, selection: NSRange, composing: Bool = false,
        syntax: [MarkdownToken]? = nil, sourceMode: Bool = false
    ) {
        guard !composing, selection.length == 0, Range(selection, in: text) != nil else { return nil }
        let line = (text as NSString).lineRange(for: selection)
        let before = NSRange(location: line.location, length: selection.location - line.location)
        guard let bounds = Range(before, in: text), let candidate = Self.candidate(text[bounds]) else { return nil }
        guard !sourceMode || [.wiki, .person, .emoji].contains(candidate.trigger) else { return nil }
        let span = NSRange(candidate.range, in: text)
        let tokens = syntax ?? MarkdownSyntax.tokens(in: text)
        guard !tokens.contains(where: { $0.preventsCompletion(in: span) }) else { return nil }
        snapshot = text
        caret = selection
        trigger = candidate.trigger
        query = String(text[candidate.range].dropFirst(trigger.rawValue.count))
        if trigger == .slash, span.location > line.location {
            guard let marker = text[bounds].firstIndex(of: "#"),
                  tokens.contains(where: { $0.startsHeading(at: span.location) }) else { return nil }
            range = NSRange(marker..<bounds.upperBound, in: text)
        } else {
            range = span
        }
    }

    var slashRange: NSRange? { trigger == .slash ? range : nil }

    private typealias Candidate = (trigger: Trigger, range: Range<String.Index>)

    private static func candidate(_ line: Substring) -> Candidate? {
        if let open = line.range(of: "[[", options: .backwards) {
            let query = line[open.upperBound...]
            if !query.contains("]") { return wiki(in: line, start: open.lowerBound, query: query) }
        }
        if let slash = slashQuery(in: line) { return (.slash, slash) }
        return shortcut(in: line)
    }

    private static func slashQuery(in line: Substring) -> Range<String.Index>? {
        guard let start = line.firstIndex(of: "/") else { return nil }
        let prefix = line[..<start]
        guard prefix.isEmpty || (prefix.last?.isWhitespace == true && prefix.contains("#")) else { return nil }
        let query = line[start...].dropFirst()
        guard query.utf16.count <= 48,
              query.allSatisfy(isCommandCharacter),
              !MarkdownBlocks.endsInLiteral(line.base[..<line.endIndex]) else { return nil }
        return start..<line.endIndex
    }

    private static func isCommandCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber || " _-".contains(character)
    }

    private static func shortcut(in line: Substring) -> Candidate? {
        for kind in [Trigger.person, .emoji, .tag] {
            if let range = shortcut(kind, in: line) { return (kind, range) }
        }
        return nil
    }

    private static func wiki(in line: Substring, start: String.Index, query: Substring) -> Candidate? {
        let prefix = line[..<start]
        guard prefix.last != "\\", !query.contains("|") else { return nil }
        if prefix.last == "!" {
            guard prefix.dropLast().last != "\\" else { return nil }
            return (.media, line.index(before: start)..<line.endIndex)
        }
        guard query.utf16.count >= 2 else { return nil }
        return (.wiki, start..<line.endIndex)
    }

    private static func shortcut(_ kind: Trigger, in line: Substring) -> Range<String.Index>? {
        guard let trigger = line.range(of: kind.rawValue, options: .backwards) else { return nil }
        if let previous = line[..<trigger.lowerBound].last,
           !previous.isWhitespace, !"([{:>,-".contains(previous) { return nil }
        let query = line[trigger.upperBound...]
        guard !query.isEmpty, !query.contains(where: \.isWhitespace), !query.contains("]") else { return nil }
        if kind == .tag, !query.allSatisfy(Self.tagCharacter) { return nil }
        return trigger.lowerBound..<line.endIndex
    }

    static func tagCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber || "/_-".contains(character)
    }

    func matches(_ text: String, selection: NSRange) -> Bool {
        caret == selection && text.utf8.elementsEqual(snapshot.utf8)
    }

    func edit(for choice: MarkdownChoice) -> MarkdownEdit? {
        guard choice.trigger == trigger else { return nil }
        if trigger == .slash {
            return choice.action?.slashEdit(in: snapshot, range: range)
                ?? choice.command?.edit(in: snapshot, range: range)
        }
        let suffix = (snapshot as NSString).substring(from: NSMaxRange(range))
        let replacement = choice.insertion
        switch trigger {
        case .wiki, .media:
            let closing = suffix.hasPrefix("]]") ? 2 : 0
            let span = NSRange(location: range.location, length: range.length + closing)
            return MarkdownEdit(span, replacement)
        case .tag, .person:
            return MarkdownEdit(range, replacement + (suffix.first?.isWhitespace == true ? "" : " "))
        default:
            return MarkdownEdit(range, replacement)
        }
    }
}

private extension MarkdownToken {
    func startsHeading(at offset: Int) -> Bool {
        guard case .heading = kind else { return false }
        return content.location == offset
    }

    func preventsCompletion(in span: NSRange) -> Bool {
        switch kind {
        case .fence, .code: return NSIntersectionRange(range, span).length > 0
        default: return false
        }
    }
}

struct MarkdownChoice: Equatable {
    let trigger: MarkdownCompletion.Trigger
    let title: String
    let insertion: String
    var action: MarkdownAction?
    var command: MarkdownSlashCommand?
    var detail: String?
    var isImage = false
}

struct MarkdownPicker {
    let match: MarkdownCompletion
    let options: [MarkdownChoice]
    private(set) var highlighted = 0
    private(set) var dismissed = false
    var current: MarkdownChoice { options[highlighted] }

    struct Highlight {
        let match: MarkdownCompletion
        let choice: MarkdownChoice

        func matches(_ item: MarkdownChoice) -> Bool {
            choice.trigger == item.trigger && choice.insertion == item.insertion
                && choice.action == item.action && choice.command == item.command
        }
    }

    var highlight: Highlight { Highlight(match: match, choice: current) }

    init?(match: MarkdownCompletion, options: [MarkdownChoice], restoring previous: Highlight? = nil) {
        guard !options.isEmpty else { return nil }
        self.match = match
        self.options = options
        if let previous, previous.match == match, let index = options.firstIndex(where: previous.matches) {
            highlighted = index
        }
    }

    mutating func move(by delta: Int) {
        highlighted = (highlighted + options.count + delta % options.count) % options.count
    }

    mutating func dismiss() { dismissed = true }

    func accept(
        _ option: MarkdownChoice, in text: String, selection: NSRange, composing: Bool = false
    ) -> MarkdownEdit? {
        guard !dismissed, !composing, options.contains(option), match.matches(text, selection: selection) else {
            return nil
        }
        return match.edit(for: option)
    }
}
