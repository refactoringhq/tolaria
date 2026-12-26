import SwiftUI

struct MarkdownTableGrid: View {
    private typealias Cell = MarkdownTable.Position

    @Binding var table: MarkdownTable
    @Environment(\.horizontalSizeClass) private var width
    @ScaledMetric(relativeTo: .body) private var baseWidth: CGFloat = 154
    @State private var selected: Cell
    @FocusState private var focused: Cell?

    init(table: Binding<MarkdownTable>, initial: MarkdownTable.Position) {
        _table = table
        _selected = State(initialValue: initial)
    }

    var body: some View {
        VStack(spacing: 0) {
            controls
            Divider()
            ScrollViewReader { reader in
                ScrollView([.vertical, .horizontal]) {
                    LazyVStack(alignment: .leading, spacing: 1) {
                        ForEach(0..<table.rowCount, id: \.self) { row in
                            gridRow(row)
                        }
                    }
                    .background(Color(uiColor: .separator))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .padding(16)
                }
                .scrollDismissesKeyboard(.interactively)
                .onAppear { reader.scrollTo(selected, anchor: .center) }
                .onChange(of: focused) { _, cell in
                    guard let cell else { return }
                    selected = cell
                    reader.scrollTo(cell, anchor: .center)
                }
            }
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .toolbar {
            ToolbarItem(placement: .keyboard) {
                HStack {
                    Spacer()
                    Button(tr("common.done")) { focused = nil }
                }
            }
        }
    }

    private var controls: some View {
        HStack(spacing: 6) {
            Text(label(for: selected)).font(.subheadline).lineLimit(1).minimumScaleFactor(0.7)
            Spacer()
            alignmentMenu
            operationsMenu
        }
        .padding(.horizontal)
        .padding(.vertical, 4)
        .background(.bar)
    }

    private var selectedAlignment: Binding<MarkdownTable.Alignment> {
        Binding {
            guard table.alignments.indices.contains(selected.column) else { return .natural }
            return table.alignments[selected.column]
        } set: { value in
            guard table.alignments.indices.contains(selected.column) else { return }
            table.alignments[selected.column] = value
        }
    }

    private var alignmentMenu: some View {
        Menu {
            Picker(tr("editor.table.alignment"), selection: selectedAlignment) {
                ForEach(MarkdownTable.Alignment.allCases, id: \.self) { alignment in
                    Label(alignment.title, systemImage: alignment.symbol).tag(alignment)
                }
            }
        } label: {
            Image(systemName: selectedAlignment.wrappedValue.symbol).frame(width: 44, height: 44)
        }
        .accessibilityLabel(tr("editor.table.alignment"))
        .accessibilityIdentifier("note.table.alignment")
    }

    private var operationsMenu: some View {
        Menu {
            ForEach(TableOperation.available(for: selected, in: table), id: \.self) { operation in
                Button(role: operation.removal ? .destructive : nil) {
                    selected = operation.perform(on: &table, at: selected)
                    focused = selected
                } label: {
                    Label(operation.title, systemImage: operation.symbol)
                }
            }
        } label: {
            Image(systemName: "tablecells").frame(width: 44, height: 44)
        }
        .accessibilityLabel(tr("editor.table.edit"))
        .accessibilityIdentifier("note.table.structure")
    }

    private func gridRow(_ row: Int) -> some View {
        HStack(spacing: 1) {
            ForEach(0..<table.columnCount, id: \.self) { column in
                let color = row == 0 ? UIColor.tertiarySystemBackground : .secondarySystemGroupedBackground
                field(at: Cell(row: row, column: column))
                    .frame(width: width == .regular ? baseWidth * 1.3 : baseWidth)
                    .frame(maxHeight: .infinity)
                    .background(Color(uiColor: color))
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func field(at cell: Cell) -> some View {
        let binding = Binding(get: { table[cell.row, cell.column] }, set: { table[cell.row, cell.column] = $0 })
        let placeholder = cell.row == 0 ? label(for: cell) : ""
        let selected = selected == cell
        return TextField(placeholder, text: binding, axis: .vertical)
            .focused($focused, equals: cell)
            .font(cell.row == 0 ? .headline : .body)
            .multilineTextAlignment(table.alignments[cell.column].textAlignment)
            .textFieldStyle(.plain)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .frame(minHeight: 50)
            .background(selected ? Color.accentColor.opacity(0.08) : .clear)
            .overlay(Rectangle().strokeBorder(selected ? Color.accentColor : .clear, lineWidth: 2))
            .accessibilityLabel(label(for: cell))
            .accessibilityIdentifier("note.table.\(cell.row).\(cell.column)")
            .id(cell)
    }

    private func label(for cell: Cell) -> String {
        if cell.row == 0 {
            return tr("editor.table.column").replacingOccurrences(of: "{index}", with: String(cell.column + 1))
        }
        return tr("editor.table.cell")
            .replacingOccurrences(of: "{row}", with: String(cell.row))
            .replacingOccurrences(of: "{column}", with: String(cell.column + 1))
    }
}

private extension MarkdownTable.Alignment {
    var title: String {
        switch self {
        case .natural: return tr("editor.table.alignDefault")
        case .left: return tr("editor.table.alignLeft")
        case .right: return tr("editor.table.alignRight")
        case .center: return tr("editor.table.alignCenter")
        }
    }

    var symbol: String {
        switch self {
        case .natural: return "text.justify"
        case .left: return "text.alignleft"
        case .right: return "text.alignright"
        case .center: return "text.aligncenter"
        }
    }

    var textAlignment: TextAlignment {
        switch self {
        case .natural, .left: return .leading
        case .right: return .trailing
        case .center: return .center
        }
    }
}

extension TableOperation {
    var removal: Bool { self == .removeRow || self == .removeColumn }

    var title: String {
        switch self {
        case .insertAbove: return tr("editor.sheet.context.insertRowAbove")
        case .insertBelow: return tr("editor.sheet.context.insertRowBelow")
        case .insertLeft: return tr("editor.sheet.context.insertColumnLeft")
        case .insertRight: return tr("editor.sheet.context.insertColumnRight")
        case .removeRow: return tr("editor.table.removeRow")
        case .removeColumn: return tr("editor.table.removeColumn")
        }
    }

    var symbol: String {
        switch self {
        case .insertAbove: return "rectangle.topthird.inset.filled"
        case .insertBelow: return "rectangle.bottomthird.inset.filled"
        case .insertLeft: return "rectangle.leftthird.inset.filled"
        case .insertRight: return "rectangle.rightthird.inset.filled"
        case .removeRow, .removeColumn: return "trash"
        }
    }
}
