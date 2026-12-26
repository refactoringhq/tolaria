import Foundation

/// Tokens are in source order. The parser permits nesting but never crossing,
/// so each child can consume its own delimiters without losing its parent.
struct ReadingMarks {
    let text: NSString

    func read(_ marks: inout ArraySlice<MarkdownToken>, inheriting outer: Emphasis = []) -> [ReadingInline] {
        let parent = marks.removeFirst()
        let traits = outer.union(parent.emphasis)
        var cursor = parent.content.location
        let end = NSMaxRange(parent.content)
        var pieces: [ReadingInline] = []
        func append(until limit: Int) {
            guard cursor < limit else { return }
            let label = text.substring(with: NSRange(cursor..<limit))
            let decoration = traits.subtracting(.both)
            pieces.append(ReadingInline(label: label, style: style(traits), decorations: decoration))
        }
        while let child = marks.first, NSMaxRange(child.range) <= end {
            append(until: child.range.location)
            pieces += read(&marks, inheriting: traits)
            cursor = NSMaxRange(child.range)
        }
        append(until: end)
        return pieces
    }

    private func style(_ traits: Emphasis) -> ReadingInline.Style {
        switch traits.intersection(.both) {
        case .both: .boldItalic
        case .bold: .bold
        case .italic: .italic
        default: traits.contains(.strike) ? .strike : .highlight
        }
    }
}
