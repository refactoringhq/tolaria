import SwiftUI

/// The cell owns the tap. Show link labels without giving SwiftUI a second
/// action that could open the destination instead of the original cell.
struct TableCellText {
    let styled: AttributedString
    var label: String { String(styled.characters) }

    init(_ source: String) {
        guard source.contains("[[") || source.contains("==") else {
            styled = Self.inline(source)
            return
        }
        let text = source as NSString
        var result = AttributedString()
        var start = 0
        for token in MarkdownSyntax.tokens(in: source) where token.range.location >= start {
            guard token.kind == .highlight || token.isWikilink(in: text) else { continue }
            result += Self.inline(text.substring(with: NSRange(start..<token.range.location)))
            var value = Self.inline(text.substring(with: token.content))
            if token.kind == .highlight {
                value.backgroundColor = Color.yellow.opacity(0.33)
            } else {
                value.foregroundColor = Color.accentColor
            }
            result += value
            start = NSMaxRange(token.range)
        }
        styled = result + Self.inline(text.substring(from: start))
    }

    private static func inline(_ text: String) -> AttributedString {
        guard !text.isEmpty else { return AttributedString() }
        let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        guard var value = try? AttributedString(markdown: text, options: options) else { return AttributedString(text) }
        for run in value.runs where run.link != nil {
            value[run.range].foregroundColor = Color.accentColor
            value[run.range].link = nil
        }
        return value
    }
}

struct ReadingTable: View {
    let table: MarkdownTable
    let actions: ReadingActions
    @ScaledMetric(relativeTo: .body) private var width: CGFloat = 152

    var body: some View {
        let headers = (0..<table.columnCount).map { TableCellText(table[0, $0]) }
        ScrollView(.horizontal) {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(0..<table.rowCount, id: \.self) { row in
                    HStack(alignment: .top, spacing: 0) {
                        ForEach(0..<table.columnCount, id: \.self) { column in
                            cell(row, column, header: headers[column])
                        }
                    }
                    .background(row == 0 ? Color.secondary.opacity(0.12) : .clear)
                    if row + 1 < table.rowCount { Divider() }
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .overlay { RoundedRectangle(cornerRadius: 10).stroke(.quaternary, lineWidth: 1) }
            .padding(.bottom, 8)
        }
        .accessibilityIdentifier("note.reader.table.\(table.range.location)")
    }

    private func cell(_ row: Int, _ column: Int, header: TableCellText) -> some View {
        let text = row == 0 ? header : TableCellText(table[row, column])
        let label = row == 0 || header.label.isEmpty ? text.label : header.label + ", " + text.label
        let (target, edge) = table.alignments[column].cellAlignment
        return Button {
            actions.cell(table, MarkdownTable.Position(row: row, column: column))
        } label: {
            Text(text.styled)
                .font(row == 0 ? .subheadline.weight(.semibold) : .body)
                .multilineTextAlignment(target)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 44, alignment: edge)
                .containerRelativeFrame(.horizontal) { length, _ in
                    max(width, floor(length / CGFloat(table.columnCount)))
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: label))
        .accessibilityHint(actions.editable ? tr("editor.table.edit") : "")
        .accessibilityAddTraits(row == 0 ? .isHeader : [])
        .accessibilityIdentifier("note.reader.cell.\(table.range.location).\(row).\(column)")
        .disabled(!actions.editable)
    }
}

extension MarkdownTable.Alignment {
    var cellAlignment: (TextAlignment, SwiftUI.Alignment) {
        switch self {
        case .natural, .left: (.leading, .leading)
        case .right: (.trailing, .trailing)
        case .center: (.center, .center)
        }
    }
}
