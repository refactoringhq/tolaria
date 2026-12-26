import Foundation

/// Keep whitespace outside a pair of delimiters. Share an outer pair
/// across consecutive words when they have a common trait.
struct EmphasisWriter {
    private typealias Letter = EmphasisSelection.Letter
    private typealias Slice = ArraySlice<Letter>
    private var text = ""
    private var position = 0
    private var start: Int?
    private var end = 0

    mutating func edit(_ letters: [EmphasisSelection.Letter], replacing span: NSRange) -> MarkdownEdit {
        var rest = letters[...]
        while let first = rest.first {
            if first.style.isEmpty || first.value.isWhitespace {
                append(first)
                rest = rest.dropFirst()
                continue
            }
            let styled = rest.prefix { !$0.value.isNewline && (!$0.style.isEmpty || $0.value.isWhitespace) }
            let finish = styled.lastIndex { !$0.value.isWhitespace } ?? styled.startIndex
            write(styled[...finish])
            rest = rest[(finish + 1)...]
        }
        let selection = NSRange((start ?? end)..<end)
        return MarkdownEdit(span, text, selecting: selection)
    }

    private mutating func write(_ letters: Slice) {
        let common = letters.reduce(Emphasis.both) { $1.value.isWhitespace ? $0 : $0.intersection($1.style) }
        guard !common.isEmpty else { return split(letters) }
        delimit(common)
        var inner = Emphasis()
        for letter in letters {
            let style = letter.value.isWhitespace ? Emphasis() : letter.style.subtracting(common)
            if style != inner {
                delimit(inner)
                delimit(style)
                inner = style
            }
            append(letter)
        }
        delimit(inner)
        delimit(common)
    }

    private mutating func split(_ letters: Slice) {
        var rest = letters
        while let first = rest.first {
            if first.value.isWhitespace {
                append(first)
                rest = rest.dropFirst()
                continue
            }
            var common = first.style
            let part = rest.prefix { letter in
                common.formIntersection(letter.style)
                return !letter.value.isWhitespace && !common.isEmpty
            }
            write(part)
            rest = rest.dropFirst(part.count)
        }
    }

    private mutating func append(_ letter: Letter) {
        if letter.selected, start == nil { start = position }
        text.append(letter.value)
        position += letter.value.utf16.count
        if letter.selected { end = position }
    }

    private mutating func delimit(_ style: Emphasis) {
        text += style.marker
        position += style.rawValue
    }
}
