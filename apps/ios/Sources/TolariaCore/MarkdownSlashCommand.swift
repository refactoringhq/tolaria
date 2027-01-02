import Foundation

/// These commands belong to slash completion only. Formatting actions are
/// also offered independently by the command palette and the keyboard menus.
enum MarkdownSlashCommand: String, CaseIterable {
    case callout, linkToNote, examples, previousBlock, nextBlock

    private var keywords: String {
        switch self {
        case .callout: "callout tip"
        case .linkToNote: "link to note wikilink"
        case .examples: "editor examples field guide"
        case .previousBlock: "previous block"
        case .nextBlock: "next block"
        }
    }

    static func choices(for match: MarkdownCompletion, label: (Self) -> String) -> [MarkdownChoice] {
        guard match.trigger == .slash else { return [] }
        let query = match.query.folded
        return allCases.compactMap { $0.choice(matching: query, title: label($0)) }
    }

    func choice(matching query: String, title: String) -> MarkdownChoice? {
        let words = (title + " " + keywords).folded
        guard query.isEmpty || words.contains(query) else { return nil }
        return MarkdownChoice(trigger: .slash, title: title, insertion: "", command: self)
    }

    func edit(in text: String, range: NSRange) -> MarkdownEdit? {
        guard let span = Range(range, in: text), let slash = text[span].firstIndex(of: "/") else { return nil }
        if self == .callout { return MarkdownEdit(range, "> [!TIP] ") }
        // Navigation and link insertion must leave an existing heading marker intact.
        return MarkdownEdit(NSRange(slash..<span.upperBound, in: text), "")
    }
}
