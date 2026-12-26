import SwiftUI

struct InspectorPropertyForm: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let editor: EditorSession
    let field: InspectorField?
    @State private var baseline: InspectorBaseline
    @State private var key: String
    @State private var value: String
    @State private var kind: InspectorKind
    @State private var choosingKind = false
    @State private var deleting = false
    @State private var failed = false
    @State private var stale = false
    @FocusState private var focus: Input?

    private enum Input { case key, value }

    init(
        editor: EditorSession, field: InspectorField?, suggestedKey: String = "", suggestedKind: InspectorKind = .text
    ) {
        self.editor = editor
        self.field = field
        _baseline = State(initialValue: InspectorBaseline(editor.note.source))
        _key = State(initialValue: field?.key ?? suggestedKey)
        _value = State(initialValue: field?.text ?? "")
        _kind = State(initialValue: field?.kind ?? suggestedKind)
    }

    var body: some View {
        let conflict = field == nil && !name.isEmpty && !InspectorSnapshot(note: editor.note).canAdd(name)
        Form {
            Section {
                if field == nil { nameInput }
                kindPicker
            } footer: {
                if conflict { Text(tr("workspace.action.nameAlreadyExists")).foregroundStyle(.red) }
            }
            Section {
                valueInput
            } footer: {
                if converted == nil { Text(tr("inspector.empty.invalidProperties")).foregroundStyle(.red) }
            }
            suggestions
            if field != nil { deleteAction }
        }
        .disabled(!model.canEditAppearance(editor))
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(field?.displayName ?? tr("inspector.properties.addProperty"))
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .interactiveDismissDisabled(changed)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.save")) { save(converted) }
                    .keyboardShortcut(.defaultAction)
                    .disabled(!canSave || conflict)
                    .accessibilityIdentifier("inspector.save")
            }
        }
        .onAppear { focus = key.isEmpty ? .key : .value }
        .alert(tr(stale ? "mobile.native.staleInspector" : "inspector.empty.invalidProperties"), isPresented: $failed) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private var name: String { key.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var converted: String? { kind.value(value) }

    private var canSave: Bool {
        !name.isEmpty && converted != nil && changed && model.canEditAppearance(editor)
    }

    private var changed: Bool {
        guard let field else { return !name.isEmpty || !value.isEmpty }
        return field.text != value || field.kind != kind
    }

    private var nameInput: some View {
        TextField(tr("inspector.properties.propertyName"), text: $key)
            .focused($focus, equals: .key)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .submitLabel(.next)
            .onSubmit { focus = .value }
            .onChange(of: key) { _, next in
                if !choosingKind { kind = model.listPreferences.suggestedKind(for: next) }
            }
            .accessibilityIdentifier("inspector.key")
    }

    private var kindPicker: some View {
        let selection = Binding(get: { kind }, set: select)
        return Picker(tr("inspector.properties.valueKind"), selection: selection) {
            ForEach(InspectorKind.allCases, id: \.self) { option in
                Label(option.label, systemImage: option.icon).tag(option)
            }
        }
        .accessibilityIdentifier("inspector.kind")
    }

    private func select(_ option: InspectorKind) {
        choosingKind = true
        kind = option
        if kind == .boolean {
            focus = nil
            value = String(!["no", "false", "0", "off"].contains(value.lowercased()))
        }
        if kind == .date || kind == .color { focus = nil }
    }

    @ViewBuilder private var valueInput: some View {
        switch kind {
        case .boolean:
            if let field, field.kind == .boolean, field.switchValue == nil, !choosingKind {
                Text(verbatim: field.text).foregroundStyle(.secondary)
            }
            let state = Binding(get: { converted == "true" }, set: { value = String($0) })
            Toggle(tr("inspector.properties.valuePlaceholder"), isOn: state)
        case .date:
            let selected = Binding(get: { InspectorDate.parse(value) ?? Date() }, set: {
                value = InspectorDate.format($0)
                focus = nil
            })
            DatePicker(tr("inspector.properties.pickDate"), selection: selected, displayedComponents: .date)
            valueField.keyboardType(.numbersAndPunctuation)
        case .color:
            InspectorColorInput(hex: $value)
            valueField
        case .url:
            valueField.keyboardType(.URL).textContentType(.URL)
        case .number:
            valueField.keyboardType(.numbersAndPunctuation)
        default:
            valueField
        }
    }

    private var valueField: some View {
        TextField(tr("inspector.properties.valuePlaceholder"), text: $value, axis: .vertical)
            .textInputAutocapitalization(kind == .text ? .sentences : .never)
            .autocorrectionDisabled(kind != .text)
            .lineLimit(1...8)
            .focused($focus, equals: .value)
            .accessibilityIdentifier("inspector.value")
    }

    @ViewBuilder private var suggestions: some View {
        if kind == .status || kind == .list {
            let options = suggestionsForKind()
            if !options.isEmpty {
                Section(kind.label) {
                    ForEach(options, id: \.self) { suggestion in
                        Button(suggestion) {
                            value = kind == .list ? InspectorList.completing(value, with: suggestion) : suggestion
                        }
                    }
                }
            }
        }
    }

    private func suggestionsForKind() -> [String] {
        let query = kind == .list ? InspectorList.parts(value)?.last ?? "" : ""
        let items = model.library.notes.flatMap { note -> [String] in
            if kind == .status { return [note.field(name) ?? note.status] }
            if NoteHeader.canonical(name) == "tags" { return note.tags }
            guard let text = note.field(name) else { return [] }
            return InspectorList.parts(text) ?? []
        }
        let matches = Set(items).filter { !$0.isEmpty && (query.isEmpty || $0.localizedCaseInsensitiveContains(query)) }
        return Array(matches.sorted().prefix(12))
    }

    private var deleteAction: some View {
        Section {
            Button(tr("inspector.properties.deleteProperty"), role: .destructive) { deleting = true }
                .confirmationDialog(tr("inspector.properties.deleteProperty"), isPresented: $deleting) {
                    Button(tr("common.remove"), role: .destructive) { save(nil) }
                } message: { Text(name) }
                .disabled(model.syncing)
        }
    }

    private func saveTitle(_ title: String, in vault: Vault) {
        let expected = baseline
        let mode = kind
        model.execute({
            guard model.editor === editor, expected.matches(editor.source) else {
                throw WorkspaceFileError.externalChange
            }
            return try .updateTitle(editor.currentNote(), to: title, kind: mode)
        }, completion: {
            Task { @MainActor in
                model.saveDisplayMode(PropertyDisplayEdit(key: "title", kind: mode), in: vault)
            }
        })
    }

    private func save(_ text: String?) {
        guard model.canEditAppearance(editor), let vault = model.active else { return }
        do {
            guard editor.finishComposition(), baseline.matches(editor.source) else {
                stale = true
                throw WorkspaceFileError.externalChange
            }
            if NoteHeader.canonical(name) == "title", let text, !text.isEmpty {
                saveTitle(text, in: vault)
                return
            }
            try editor.change(name, to: text, kind: kind)
            if text != nil, let saved = editor.note.property(name) {
                let edit = PropertyDisplayEdit(key: saved.name, kind: kind)
                model.saveDisplayMode(edit, in: vault)
            }
            dismiss()
        } catch {
            failed = true
        }
    }
}

private struct InspectorColorInput: View {
    @Binding var hex: String

    var body: some View {
        ColorPicker(tr("customize.color"), selection: Binding(get: { selected }, set: assign), supportsOpacity: false)
    }

    private var selected: Color {
        InspectorSwatch.color(hex) ?? .accentColor
    }

    private func assign(_ color: Color) {
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        guard UIColor(color).getRed(&red, green: &green, blue: &blue, alpha: nil) else { return }
        hex = "#" + [red, green, blue].map {
            String(format: "%02X", Int((min(max($0, 0), 1) * 255).rounded()))
        }.joined()
    }
}
