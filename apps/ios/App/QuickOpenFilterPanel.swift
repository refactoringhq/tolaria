import SwiftUI

struct QuickOpenFilterPanel: View {
    @Environment(\.dismiss) private var dismiss
    @Binding var filters: [QuickOpenToken]
    private let choices: [QuickOpenFilter]

    init(notes: [Note], archived: Bool, filters: Binding<[QuickOpenToken]>) {
        _filters = filters
        choices = QuickOpenOptions(notes: notes, filters: [], collectPaths: false, archived: archived).choices
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(tr("mobile.native.searchRelationships")) {
                    ForEach(QuickOpenRelationship.allCases, id: \.self) { mode in
                        row(.relationship(mode))
                    }
                }
                Section(tr("mobile.native.searchIncludes")) {
                    row(.quick(.favorite))
                    ForEach(QuickOpenContent.allCases, id: \.self) { flag in
                        row(.content(flag))
                    }
                }
                properties
                group("sidebar.group.types", choices: choices.filter { if case .type = $0 { true } else { false } })
                group("sidebar.group.folders", choices: choices.filter { if case .folder = $0 { true } else { false } })
            }
            .navigationTitle(tr("viewDialog.filtersLabel"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(tr("mobile.native.searchReset")) { filters.removeAll() }
                        .disabled(filters.isEmpty)
                        .accessibilityIdentifier("filters.reset")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr("common.done")) { dismiss() }
                        .accessibilityIdentifier("filters.done")
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private var properties: some View {
        Section(tr("inspector.title.properties")) {
            ForEach(filters, id: \.self) { option in
                if case .property = option { row(option) }
            }
            NavigationLink {
                QuickOpenPropertyEditor(filters: $filters)
            } label: {
                Label(tr("viewDialog.filter.addFilter"), phosphor: "plus-circle")
                    .foregroundStyle(.tint)
            }
            .accessibilityIdentifier("filters.property.add")
        }
    }

    @ViewBuilder private func group(_ title: String, choices: [QuickOpenFilter]) -> some View {
        if !choices.isEmpty {
            Section(tr(title)) {
                ForEach(choices, id: \.self) { choice in row(.quick(choice)) }
            }
        }
    }

    private func row(_ token: QuickOpenToken) -> some View {
        let selected = filters.contains(token)
        return Button {
            filters.toggle(token)
        } label: {
            HStack(spacing: 12) {
                token.icon.frame(width: 23)
                Text(token.title).foregroundStyle(.primary)
                Spacer()
                if selected { PhosphorMark("check", size: 18).foregroundStyle(.tint) }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier("filters." + token.identifier)
    }
}

private struct QuickOpenPropertyEditor: View {
    @Environment(\.dismiss) private var dismiss
    @Binding var filters: [QuickOpenToken]
    @State private var key = ""
    @State private var value = ""
    @State private var operation = RuleOp.equals

    private var proposed: QuickOpenToken? {
        let text = operation.needsValue ? value : ""
        if operation.needsValue && text.folded.isEmpty { return nil }
        guard let field = QuickOpenProperty(key, value: text, contains: operation == .contains),
              !filters.contains(.property(field)) else { return nil }
        return .property(field)
    }

    var body: some View {
        Form {
            Section {
                HStack {
                    TextField(tr("viewDialog.filter.fieldLabel"), text: $key)
                        .textInputAutocapitalization(.never)
                        .accessibilityIdentifier("filters.field")
                    Menu {
                        Button(tr("noteList.sort.status")) { key = "status" }
                        Button(tr("inspector.properties.valueKind.list")) { key = "tags" }
                    } label: {
                        PhosphorMark("caret-down", size: 17).frame(width: 44, height: 44)
                    }
                    .accessibilityLabel(tr("viewDialog.filter.fieldLabel"))
                }
                Picker(tr("viewDialog.filtersLabel"), selection: $operation) {
                    Text(tr("viewDialog.filter.operator.equals")).tag(RuleOp.equals)
                    Text(tr("viewDialog.filter.operator.contains")).tag(RuleOp.contains)
                    Text(tr("viewDialog.filter.operator.is_not_empty")).tag(RuleOp.nonempty)
                }
                .pickerStyle(.inline)
                .labelsHidden()
                if operation.needsValue {
                    TextField(tr("viewDialog.filter.valueLabel"), text: $value)
                        .accessibilityIdentifier("filters.value")
                }
            }
        }
        .autocorrectionDisabled()
        .navigationTitle(tr("viewDialog.filter.addFilter"))
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("inspector.relationship.add")) {
                    guard let proposed else { return }
                    filters.toggle(proposed)
                    dismiss()
                }
                .disabled(proposed == nil)
                .accessibilityIdentifier("filters.property.apply")
            }
        }
    }
}
