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
        writeRuns(letters[...])
        return MarkdownEdit(span, text, selecting: NSRange((start ?? end)..<end))
    }

    private mutating func writeRuns(_ letters: Slice) {
        var rest = letters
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
    }

    private mutating func write(_ letters: Slice) {
        let common = letters.reduce(Emphasis.all) { $1.value.isWhitespace ? $0 : $0.intersection($1.style) }
        guard !common.isEmpty else { return split(letters) }
        let markers = common.markers
        delimit(markers.joined())
        // Every recursive level removes at least one of the four traits.
        let inner = letters.map { letter in
            var value = letter
            value.style.subtract(common)
            return value
        }
        writeRuns(inner[...])
        delimit(markers.reversed().joined())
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

    private mutating func delimit(_ marker: String) {
        text += marker
        position += marker.utf16.count
    }
}
