import Foundation

struct Emphasis: OptionSet, Hashable {
    let rawValue: Int
    static let italic = Emphasis(rawValue: 1)
    static let bold = Emphasis(rawValue: 2)
    static let both: Emphasis = [.bold, .italic]
    static let strike = Emphasis(rawValue: 4)
    static let highlight = Emphasis(rawValue: 8)
    static let all: Emphasis = [.both, .strike, .highlight]

    var markers: [String] {
        var result: [String] = []
        if contains(.highlight) { result.append("==") }
        if contains(.strike) { result.append("~~") }
        let stars = intersection(.both).rawValue
        if stars > 0 { result.append(String(repeating: "*", count: stars)) }
        return result
    }

    var actions: Set<MarkdownAction> {
        var result: Set<MarkdownAction> = []
        if contains(.bold) { result.insert(.bold) }
        if contains(.italic) { result.insert(.italic) }
        if contains(.strike) { result.insert(.strikethrough) }
        if contains(.highlight) { result.insert(.highlight) }
        return result
    }
}

extension MarkdownToken {
    var emphasis: Emphasis { kind.emphasis }
}

extension MarkdownToken.Kind {
    var emphasis: Emphasis {
        switch self {
        case .bold: .bold
        case .italic: .italic
        case .boldItalic: .both
        case .strike: .strike
        case .highlight: .highlight
        default: []
        }
    }
}

/// A selection can begin inside one run and end in another. Work on
/// visible characters, retaining UTF-16 offsets for the TextKit edit.
struct EmphasisSelection {
    struct Letter {
        let value: Character
        let selected: Bool
        var style: Emphasis
    }

    private let source: String
    private let original: NSRange
    private let span: NSRange
    private let letters: [Letter]
    let common: Emphasis

    init?(_ selection: MarkdownSelection, tokens: [MarkdownToken]) {
        guard !selection.content.isEmpty else { return nil }
        source = selection.content.base
        let map = EmphasisMap(source, tokens: tokens, range: selection.range)
        span = map.span
        guard let bounds = Range(span, in: source) else { return nil }
        var result: [Letter] = []
        var index = span.location
        for character in source[bounds] {
            defer { index += character.utf16.count }
            guard !map.punctuation.contains(index) else { continue }
            let selected = NSLocationInRange(index, selection.range) && map.canStyle(character, at: index)
            result.append(Letter(value: character, selected: selected, style: map.style(at: index)))
        }
        let selected = result.filter(\.selected)
        common = selected.isEmpty ? [] : selected.reduce(Emphasis.all) { $0.intersection($1.style) }
        original = selection.range
        letters = result
    }

    func toggle(_ trait: Emphasis) -> MarkdownEdit {
        let unchanged = MarkdownEdit(NSRange(), "", selecting: original)
        guard letters.contains(where: \.selected) else { return unchanged }
        var changed = letters
        for index in changed.indices where changed[index].selected {
            if common.contains(trait) {
                changed[index].style.remove(trait)
            } else {
                changed[index].style.insert(trait)
            }
        }
        var output = EmphasisWriter()
        let edit = output.edit(changed, replacing: span)
        return preservesContent(edit, expected: changed) ? edit : unchanged
    }

    /// Literal stars and escapes can collide with inserted delimiters. Never
    /// replace source unless the new run parses to exactly the intended text.
    private func preservesContent(_ edit: MarkdownEdit, expected: [Letter]) -> Bool {
        let updated = edit.applying(to: source)
        let range = NSRange(location: span.location, length: edit.replacement.utf16.count)
        guard let selection = MarkdownSelection(range, in: updated),
              let parsed = Self(selection, tokens: MarkdownSyntax.tokens(in: updated)),
              parsed.span == range else { return false }
        return parsed.letters.elementsEqual(expected) { current, intended in
            guard current.value.utf8.elementsEqual(intended.value.utf8) else { return false }
            return intended.value.isWhitespace || current.style == intended.style
        }
    }
}
