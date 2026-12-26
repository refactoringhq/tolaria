import SwiftUI

struct RuleGroupEditor: View {
    @Binding var group: RuleGroup
    let fields: [String]
    let level: Int

    var body: some View {
        Form {
            Section {
                Picker(tr("viewDialog.filtersLabel"), selection: $group.any) {
                    Text(tr("viewDialog.filter.matchAll")).tag(false)
                    Text(tr("viewDialog.filter.matchAny")).tag(true)
                }
                .pickerStyle(.inline)
                .labelsHidden()
            }
            ForEach(Array(group.children.indices), id: \.self) { index in
                if group.children.indices.contains(index) {
                    row(group.children[index], index: index)
                }
            }
            Section {
                Button(tr("viewDialog.filter.addFilter"), systemImage: "plus.circle") {
                    group.children.append(.rule(ViewRule()))
                }
                .accessibilityIdentifier("view.addFilter")
                if level < 32 {
                    Button(tr("viewDialog.filter.addGroup"), systemImage: "rectangle.stack.badge.plus") {
                        group.children.append(.group(RuleGroup(any: !group.any)))
                    }
                    .accessibilityIdentifier("view.addGroup")
                }
            }
        }
        .navigationTitle(tr("viewDialog.filtersLabel"))
        .scrollDismissesKeyboard(.interactively)
    }

    private func row(_ child: RuleNode, index: Int) -> some View {
        Section {
            switch child {
            case .rule(let rule):
                RuleEditor(rule: ruleBinding(index, rule), fields: fields)
                    .id("\(level)-\(index)-rule")
            case .group(let nested):
                NavigationLink {
                    RuleGroupEditor(group: groupBinding(index, nested), fields: fields, level: level + 1)
                } label: {
                    LabeledContent(tr(nested.any ? "viewDialog.filter.matchAny" : "viewDialog.filter.matchAll")) {
                        Text(nested.children.count, format: .number)
                        if !nested.valid { Image(systemName: "exclamationmark.triangle") }
                    }
                }
            }
            Button(tr("common.remove"), systemImage: "minus.circle", role: .destructive) {
                group.children.remove(at: index)
            }
        } header: {
            if index > 0 { Text(tr(group.any ? "viewDialog.filter.or" : "viewDialog.filter.and")) }
        }
    }

    private func ruleBinding(_ index: Int, _ fallback: ViewRule) -> Binding<ViewRule> {
        Binding(get: {
            if group.children.indices.contains(index), case .rule(let rule) = group.children[index] { return rule }
            return fallback
        }, set: { value in
            if group.children.indices.contains(index) { group.children[index] = .rule(value) }
        })
    }

    private func groupBinding(_ index: Int, _ fallback: RuleGroup) -> Binding<RuleGroup> {
        Binding(get: {
            if group.children.indices.contains(index), case .group(let group) = group.children[index] { return group }
            return fallback
        }, set: { value in
            if group.children.indices.contains(index) { group.children[index] = .group(value) }
        })
    }
}

private struct RuleEditor: View {
    @Environment(Workspace.self) private var model
    @Binding var rule: ViewRule
    let fields: [String]
    @FocusState private var active: Focus?

    private enum Focus {
        case field
        case value
    }

    var body: some View {
        HStack {
            TextField(tr("viewDialog.filter.fieldLabel"), text: $rule.field)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($active, equals: .field)
                .accessibilityIdentifier("view.field")
            Menu {
                ForEach(fields, id: \.self) { key in
                    Button(key) { rule.field = key }
                }
            } label: {
                Label(tr("viewDialog.filter.fieldLabel"), systemImage: "chevron.up.chevron.down")
                    .labelStyle(.iconOnly)
                    .frame(minWidth: 44, minHeight: 44)
            }
        }
        Picker(tr("viewDialog.filtersLabel"), selection: operation) {
            ForEach(RuleOp.allCases, id: \.self) { option in
                Text(tr("viewDialog.filter.operator." + option.rawValue)).tag(option)
            }
        }
        if rule.operation.allowsRegex {
            Toggle(tr("viewDialog.filter.regex"), isOn: $rule.regex)
        }
        if rule.operation.needsValue { value }
    }

    private var operation: Binding<RuleOp> {
        Binding(get: { rule.operation }, set: { selected in
            if !selected.needsValue {
                rule.value = ""
            } else if selected.multiple && !rule.operation.multiple {
                rule.value = InspectorList.format([rule.value])
            } else if !selected.multiple && rule.operation.multiple {
                rule.value = rule.values.first ?? ""
            }
            if !selected.allowsRegex { rule.regex = false }
            rule.operation = selected
        })
    }

    @ViewBuilder private var value: some View {
        TextField(tr("viewDialog.filter.valueLabel"), text: $rule.value, axis: .vertical)
            .autocorrectionDisabled()
            .textInputAutocapitalization(.never)
            .focused($active, equals: .value)
            .accessibilityIdentifier("view.value")
        if rule.regex && !rule.valid && !rule.value.isEmpty {
            Label(tr("editor.find.invalidRegex"), systemImage: "exclamationmark.triangle").foregroundStyle(.red)
        }
        if rule.operation.date { datePicker }
        if active == .value && !rule.regex && !rule.operation.date { completions }
    }

    private var datePicker: some View {
        let preview = ViewDate.parse(rule.value, now: Date())
        return VStack(alignment: .leading) {
            DatePicker(tr("viewDialog.filter.valueLabel"), selection: Binding(
                get: { preview ?? Date() },
                set: { rule.value = InspectorDate.format($0) }
            ), displayedComponents: .date)
            if let preview {
                Text(preview.formatted(date: .long, time: .omitted)).font(.footnote).foregroundStyle(.secondary)
            } else if !rule.value.isEmpty {
                Label(InspectorDate.format(Date()), systemImage: "calendar.badge.exclamationmark")
                    .foregroundStyle(.red)
            }
        }
    }

    @ViewBuilder private var completions: some View {
        let values = suggestions
        if !values.isEmpty {
            ScrollView(.horizontal) {
                HStack {
                    ForEach(values, id: \.self) { suggestion in
                        Button(suggestion) {
                            rule.value = rule.operation.multiple
                                ? InspectorList.completing(rule.value, with: suggestion)
                                : suggestion
                        }
                        .buttonStyle(.bordered)
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
    }

    private var suggestions: [String] {
        let last = InspectorList.parts(rule.value)?.last
        let query = rule.operation.multiple ? last ?? "" : rule.value
        var values = Set<String>()
        for note in model.library.notes {
            let raw = note.property(rule.field)?.items ?? [note.value(for: rule.field)]
            for text in raw where !text.isEmpty && (query.isEmpty || text.localizedCaseInsensitiveContains(query)) {
                values.insert(text)
            }
            if values.count >= 20 { break }
        }
        return values.sorted()
    }
}
