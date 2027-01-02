import SwiftUI

struct CSVGrid: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dynamicTypeSize) private var type
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.verticalSizeClass) private var vertical
    let grid: CSVDocument
    @Binding var selected: CSVAddress
    @Binding var pending: Bool
    var edit: (() -> Void)?
    var update: ((CSVDocument) -> Void)?
    @State private var corner: CSVAddress?
    @State private var selecting = false
    @State private var formats = CSVFormats()
    @State private var draft: String?
    @State private var failed = false
    @FocusState private var typing: Bool
    @ScaledMetric private var gutter: CGFloat = 30
    @ScaledMetric private var minimum: CGFloat = 88
    @ScaledMetric private var height: CGFloat = 44
    @ScaledMetric private var header: CGFloat = 30

    private var surface: Color { Color(uiColor: .secondarySystemGroupedBackground) }
    private var sheetFont: Font { sizeClass == .regular ? .subheadline : .callout }
    private var compact: Bool { vertical == .compact || type.isAccessibilitySize }
    private var gridHeight: CGFloat { header + max(44, height) * CGFloat(grid.rowCount) }

    private var original: String { grid.raw(selected) ?? "" }
    private var range: CSVRange { CSVRange(start: selected, end: corner ?? selected) }

    var body: some View {
        Group {
            if compact {
                ScrollView { sheet }
                    .scrollDismissesKeyboard(.interactively)
            } else {
                sheet
            }
        }
        .padding(.horizontal, sizeClass == .regular ? 20 : 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background(Color(uiColor: .systemGroupedBackground))
    }

    private var sheet: some View {
        VStack(spacing: 14) {
            formulaBar
            if failed {
                Text(tr("mobile.native.csvInvalid"))
                    .font(.footnote)
                    .foregroundStyle(.red)
            }
            GeometryReader { proxy in
                let width = max(minimum, (proxy.size.width - gutter) / CGFloat(grid.columnCount))
                matrix(width: width)
            }
            .frame(maxHeight: gridHeight)
            .frame(height: compact ? min(gridHeight, header + height * 5) : nil)
            .background(surface)
            .clipShape(RoundedRectangle(cornerRadius: 13))
            if !typing { controls }
        }
        .padding(.vertical, 12)
    }

    private var formulaBar: some View {
        let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            Text(verbatim: selected.name)
                .font(.callout.weight(.semibold).monospacedDigit())
                .foregroundStyle(.secondary)
                .padding(.leading, 4)
                .fixedSize()
            if let edit {
                ScrollView(.horizontal) {
                    Text(verbatim: original)
                        .textSelection(.enabled)
                        .lineLimit(4)
                        .fixedSize(horizontal: true, vertical: false)
                }
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .background(surface, in: RoundedRectangle(cornerRadius: 11))
                Button(tr("menu.edit"), phosphor: "pencil", action: edit)
                    .labelStyle(.iconOnly)
                    .frame(minWidth: 44, minHeight: 44)
                    .disabled(model.busy || model.syncing)
                    .accessibilityIdentifier("file.csv.edit")
            } else {
                TextField(tr("mobile.native.csvValue"), text: value, axis: .vertical)
                    .lineLimit(1...4)
                    .textFieldStyle(.plain)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .frame(minHeight: 44)
                    .background(surface, in: RoundedRectangle(cornerRadius: 11))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($typing)
                    .accessibilityIdentifier("file.csv.value")
                Button(action: apply) {
                    Text(tr("mobile.native.csvSet"))
                        .fontWeight(.semibold)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .disabled(!pending || model.busy)
                .accessibilityIdentifier("file.csv.set")
                if pending {
                    Button(tr("common.cancel"), phosphor: "x", action: reset)
                        .labelStyle(.iconOnly)
                        .frame(minWidth: 44, minHeight: 44)
                }
            }
        }
        .font(sheetFont.monospacedDigit())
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
                        Color.clear.frame(width: gutter, height: header)
                        ForEach(0..<grid.columnCount, id: \.self) { column in
                            heading(CSVAddress.label(column), width: width, height: header)
                        }
                    }
                    ForEach(0..<grid.rowCount, id: \.self) { row in
                        HStack(spacing: 0) {
                            heading(String(row + 1), width: gutter, height: max(44, height))
                            ForEach(0..<grid.columnCount, id: \.self) { column in
                                cell(CSVAddress(row: row, column: column), width: width)
                            }
                        }
                        .id(row)
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .onAppear {
                if selected != .first { reader.scrollTo(selected) }
            }
            .onChange(of: grid.columnCount) {
                reader.scrollTo(selected.row, anchor: .trailing)
            }
            .onChange(of: grid.rowCount) { _, count in
                reader.scrollTo(count - 1, anchor: .bottomLeading)
            }
        }
    }

    private func heading(_ text: String, width: CGFloat, height: CGFloat) -> some View {
        Text(verbatim: text)
            .font(.caption.weight(.semibold).monospacedDigit())
            .foregroundStyle(.secondary)
            .frame(width: width, height: height)
            .accessibilityHidden(true)
    }

    private func cell(_ address: CSVAddress, width: CGFloat) -> some View {
        let highlighted = range.contains(address)
        let content = formats[address].display(grid.display(address))
        let border: Color = highlighted ? .accentColor : Color(uiColor: .separator)
        return Button {
            select(address)
        } label: {
            Text(verbatim: content)
                .font(sheetFont.monospacedDigit())
                .foregroundStyle(highlighted ? Color.accentColor : Color.primary)
                .lineLimit(1)
                .padding(.horizontal, 6)
                .frame(width: width, height: max(44, height))
                .background(highlighted ? Color.accentColor.opacity(0.09) : .clear)
                .overlay(Rectangle().strokeBorder(border, lineWidth: highlighted ? 1.5 : 0.5))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(pending)
        .accessibilityLabel(address.name)
        .accessibilityValue(content)
        .accessibilityAddTraits(highlighted ? .isSelected : [])
        .accessibilityIdentifier("file.csv." + address.name)
        .id(address)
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

    private func apply() {
        guard let draft, let changed = grid.editing(selected, value: draft) else {
            failed = true
            return
        }
        update?(changed)
        reset()
    }

    private func appendRow() {
        guard !pending, let update else { return }
        guard let changed = grid.addingRow() else { failed = true; return }
        update(changed)
        selecting = false
        select(CSVAddress(row: changed.rowCount - 1, column: 0))
    }

    private func appendColumn() {
        guard !pending, let update else { return }
        guard let changed = grid.addingColumn() else { failed = true; return }
        update(changed)
        selecting = false
        select(CSVAddress(row: selected.row, column: changed.columnCount - 1))
        model.state.telemetry.capture(.csvColumnAdded)
    }

    private func reset() {
        draft = nil
        pending = false
        typing = false
        failed = false
    }
}

private extension CSVGrid {
    var controls: some View {
        VStack(spacing: 4) {
            formatMenu
            Button(action: toggleRange) {
                Text(tr(rangeKey))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityIdentifier("file.csv.range")
            Text(tr(selecting ? "mobile.native.csvRangeHint" : "mobile.native.csvFormatHint"))
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            if update != nil { additions.padding(.top, 6) }
        }
        .disabled(pending)
        .buttonStyle(.borderless)
        .font(.subheadline.weight(.medium))
    }

    var formatMenu: some View {
        let current = formats.format(for: range)
        let title = current?.title ?? tr("mobile.native.csvMixedFormat")
        return Menu {
            ForEach(CSVNumberFormat.allCases, id: \.self) { format in
                Button {
                    guard !pending, current != format else { return }
                    formats.apply(format, to: range)
                    model.state.telemetry.capture(.csvFormatted)
                } label: {
                    if current == format {
                        Label(format.title, phosphor: "check")
                    } else {
                        Text(format.title)
                    }
                }
            }
        } label: {
            HStack(spacing: 8) {
                Text(verbatim: range.name)
                    .font(sheetFont.monospacedDigit())
                    .foregroundStyle(.primary)
                Spacer(minLength: 0)
                Text(title)
                Image(phosphor: "caret-up-down").imageScale(.small)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
            .frame(minHeight: 48)
            .background(surface, in: RoundedRectangle(cornerRadius: 15))
            .contentShape(Rectangle())
        }
        .accessibilityLabel(range.name)
        .accessibilityValue(title)
        .accessibilityIdentifier("file.csv.format")
    }

    var additions: some View {
        let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 16))
        return layout {
            Button(action: appendRow) { addLabel("editor.table.addRow") }
                .accessibilityIdentifier("file.csv.add")
            Button(action: appendColumn) { addLabel("editor.table.addColumn") }
                .disabled(!grid.canAddColumn)
                .accessibilityIdentifier("file.csv.addColumn")
        }
        .disabled(model.busy)
    }

    func addLabel(_ key: String) -> some View {
        Label(tr(key), phosphor: "plus-circle")
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
    }
}

private extension CSVNumberFormat {
    var title: String {
        switch self {
        case .number: tr("editor.sheet.context.number")
        case .dollar: tr("editor.sheet.context.currencyUsd")
        case .euro: tr("editor.sheet.context.currencyEur")
        case .percentage: tr("editor.sheet.context.percentage")
        }
    }
}
