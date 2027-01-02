import SwiftUI

struct CSVGrid: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var type
    let grid: CSVDocument
    @Binding var selected: CSVAddress
    @Binding var pending: Bool
    var edit: (() -> Void)?
    var update: ((CSVDocument) -> Void)?
    @State private var corner: CSVAddress?
    @State private var selecting = false
    @State private var currency = Set<CSVAddress>()
    @State private var draft: String?
    @State private var failed = false
    @FocusState private var typing: Bool
    @ScaledMetric private var gutter: CGFloat = 38
    @ScaledMetric private var minimum: CGFloat = 94
    @ScaledMetric private var height: CGFloat = 46

    private var original: String { grid.raw(selected) ?? "" }
    private var range: CSVRange { CSVRange(start: selected, end: corner ?? selected) }

    var body: some View {
        VStack(spacing: 0) {
            formulaBar
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
            if failed {
                Text(tr("mobile.native.csvInvalid"))
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .padding(.bottom, 8)
            }
            Divider()
            GeometryReader { proxy in
                let width = max(minimum, (proxy.size.width - gutter) / CGFloat(grid.columnCount))
                matrix(width: width)
            }
            if !typing {
                Divider()
                controls.padding(.vertical, 8)
            }
        }
        .background(Color(uiColor: .systemGroupedBackground))
    }

    private var formulaBar: some View {
        HStack(spacing: 12) {
            Text(verbatim: selected.name)
                .font(.subheadline.monospaced().weight(.semibold))
                .foregroundStyle(Color.accentColor)
                .fixedSize()
            if let edit {
                ScrollView(.horizontal) {
                    Text(verbatim: original).textSelection(.enabled).fixedSize()
                }
                Button(tr("menu.edit"), phosphor: "pencil", action: edit)
                    .labelStyle(.iconOnly)
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(model.busy || model.syncing)
                    .accessibilityIdentifier("file.csv.edit")
            } else {
                TextField(tr("mobile.native.csvValue"), text: value, axis: .vertical)
                    .lineLimit(1...4)
                    .textFieldStyle(.roundedBorder)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($typing)
                    .accessibilityIdentifier("file.csv.value")
                Button(tr("mobile.native.csvSet"), action: apply)
                    .disabled(!pending)
                    .accessibilityIdentifier("file.csv.set")
                if pending {
                    Button(tr("common.cancel"), phosphor: "x", action: reset)
                        .labelStyle(.iconOnly)
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
        .font(.body.monospacedDigit())
    }

    private var value: Binding<String> {
        Binding(get: { draft ?? original }, set: {
            failed = false
            draft = $0
            pending = !$0.utf8.elementsEqual(original.utf8)
        })
    }

    private func matrix(width: CGFloat) -> some View {
        ScrollViewReader { reader in
            ScrollView([.horizontal, .vertical]) {
                LazyVStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 0) {
                        Color.clear.frame(width: gutter, height: height)
                        ForEach(0..<grid.columnCount, id: \.self) { column in
                            heading(CSVAddress.label(column), width: width)
                        }
                    }
                    ForEach(0..<grid.rowCount, id: \.self) { row in
                        HStack(spacing: 0) {
                            heading(String(row + 1), width: gutter)
                            ForEach(0..<grid.columnCount, id: \.self) { column in
                                cell(CSVAddress(row: row, column: column), width: width)
                            }
                        }
                        .id(row)
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: grid.rowCount) { _, count in
                reader.scrollTo(count - 1, anchor: .bottomLeading)
            }
        }
    }

    private func heading(_ text: String, width: CGFloat) -> some View {
        Text(verbatim: text)
            .font(.caption.weight(.semibold).monospacedDigit())
            .foregroundStyle(.secondary)
            .frame(width: width, height: height)
            .accessibilityHidden(true)
    }

    private func cell(_ address: CSVAddress, width: CGFloat) -> some View {
        let highlighted = range.contains(address)
        let content = display(address)
        let border: Color = highlighted ? .accentColor : Color(uiColor: .separator)
        return Button {
            select(address)
        } label: {
            Text(verbatim: content)
                .font(.subheadline.monospacedDigit())
                .lineLimit(1)
                .padding(.horizontal, 6)
                .frame(width: width, height: height)
                .background(Color(uiColor: .secondarySystemGroupedBackground))
                .overlay(highlighted ? Color.accentColor.opacity(0.10) : .clear)
                .overlay(Rectangle().strokeBorder(border, lineWidth: address == selected ? 2 : 0.5))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(pending)
        .accessibilityLabel(address.name)
        .accessibilityValue(content)
        .accessibilityAddTraits(highlighted ? .isSelected : [])
        .accessibilityIdentifier("file.csv." + address.name)
    }

    private func display(_ address: CSVAddress) -> String {
        let value = grid.display(address)
        guard currency.contains(address), let number = Double(value), number.isFinite else { return value }
        return number.formatted(.currency(code: "EUR"))
    }

    private var controls: some View {
        VStack(spacing: 4) {
            let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 16))
            layout {
                Menu {
                    Button(tr("editor.sheet.context.number")) { format(asCurrency: false) }
                    Button(tr("editor.sheet.context.currencyEur")) { format(asCurrency: true) }
                } label: {
                    Text(verbatim: range.name + " · " + formatName)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .accessibilityIdentifier("file.csv.format")
                Button(tr(rangeKey), action: toggleRange)
                    .accessibilityIdentifier("file.csv.range")
                if update != nil {
                    Button(tr("editor.table.addRow"), phosphor: "plus-circle", action: append)
                        .labelStyle(.iconOnly)
                        .accessibilityIdentifier("file.csv.add")
                }
            }
            .controlSize(.regular)
            .buttonStyle(.borderless)
            .font(.subheadline.weight(.medium))
            .frame(minHeight: 44)
            .disabled(pending)
            Text(tr(selecting ? "mobile.native.csvRangeHint" : "mobile.native.csvFormatHint"))
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, 12)
    }

    private var formatName: String {
        tr(currency.contains(selected) ? "editor.sheet.context.currencyEur" : "editor.sheet.context.number")
    }

    private var rangeKey: String {
        if selecting { return "common.cancel" }
        return corner == nil ? "mobile.native.csvRange" : "noteList.bulk.clear"
    }

    private func toggleRange() {
        selecting = !selecting && corner == nil
        corner = nil
    }

    private func select(_ address: CSVAddress) {
        if selecting {
            corner = address == selected ? nil : address
            selecting = false
        } else {
            selected = address
            corner = nil
        }
        reset()
    }

    private func format(asCurrency: Bool) {
        for row in range.rows {
            for column in range.columns {
                let address = CSVAddress(row: row, column: column)
                if asCurrency { currency.insert(address) } else { currency.remove(address) }
            }
        }
    }

    private func apply() {
        guard let draft, let changed = grid.editing(selected, value: draft) else {
            failed = true
            return
        }
        update?(changed)
        reset()
    }

    private func append() {
        guard let changed = grid.addingRow() else { failed = true; return }
        update?(changed)
        selecting = false
        select(CSVAddress(row: changed.rowCount - 1, column: 0))
    }

    private func reset() {
        draft = nil
        pending = false
        typing = false
        failed = false
    }
}

private struct CSVRange {
    let start: CSVAddress
    let end: CSVAddress

    var name: String { start == end ? start.name : start.name + ":" + end.name }
    var rows: ClosedRange<Int> { min(start.row, end.row)...max(start.row, end.row) }
    var columns: ClosedRange<Int> { min(start.column, end.column)...max(start.column, end.column) }

    func contains(_ address: CSVAddress) -> Bool {
        rows.contains(address.row) && columns.contains(address.column)
    }
}
