import SwiftUI

struct ReadingTable: View {
    let table: MarkdownTable
    let actions: ReadingActions
    @ScaledMetric(relativeTo: .body) private var width: CGFloat = 152

    var body: some View {
        ScrollView(.horizontal) {
            LazyVStack(alignment: .leading, spacing: 0) {
                ForEach(0..<table.rowCount, id: \.self) { row in
                    HStack(alignment: .top, spacing: 0) {
                        ForEach(0..<table.columnCount, id: \.self) { column in
                            cell(row, column)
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

    private func cell(_ row: Int, _ column: Int) -> some View {
        let text = table[row, column]
        return Button {
            actions.cell(table, MarkdownTable.Position(row: row, column: column))
        } label: {
            Text(verbatim: text)
                .font(row == 0 ? .subheadline.weight(.semibold) : .body)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .frame(width: width, alignment: alignment(column))
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: row == 0 ? text : table[0, column] + ", " + text))
        .accessibilityHint(actions.editable ? tr("editor.table.edit") : "")
        .accessibilityAddTraits(row == 0 ? .isHeader : [])
        .accessibilityIdentifier("note.reader.cell.\(table.range.location).\(row).\(column)")
        .disabled(!actions.editable)
    }

    private func alignment(_ column: Int) -> Alignment {
        switch table.alignments[column] {
        case .natural, .left: .leading
        case .right: .trailing
        case .center: .center
        }
    }
}
