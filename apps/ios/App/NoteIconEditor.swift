import SwiftUI

struct NoteIconEditor: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let editor: EditorSession
    @State private var value: String
    @State private var query = ""
    @State private var error = false
    private let original: String?

    init(editor: EditorSession) {
        self.editor = editor
        original = editor.note.noteIcon
        _value = State(initialValue: original ?? "")
    }

    private var allowed: Bool {
        model.canEditAppearance(editor) && editor.note.acceptsNoteIcon && editor.note.noteIcon == original
    }

    private var valid: Bool {
        guard let candidate = NoteIconValue.clean(value) else { return false }
        return candidate != original && allowed
    }

    var body: some View {
        Form {
            Section {
                HStack {
                    NoteIcon(value: value)
                    TextField(tr("command.note.setIcon"), text: $value)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .accessibilityIdentifier("workspace-note-icon-input")
                        .submitLabel(.done)
                        .onSubmit { if valid { save(NoteIconValue.clean(value)) } }
                }
                if original != nil {
                    Button(tr("command.note.removeIcon"), systemImage: "minus.circle", role: .destructive) {
                        save(nil)
                    }
                    .disabled(!allowed)
                    .accessibilityIdentifier("note.icon.remove")
                }
            }
            symbols
        }
        .navigationTitle(tr("command.note.setIcon"))
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, prompt: tr("customize.searchIcons"))
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(tr("common.save")) { save(NoteIconValue.clean(value)) }
                    .disabled(!valid)
                    .accessibilityIdentifier("note.icon.save")
            }
        }
        .alert(tr("inspector.empty.invalidProperties"), isPresented: $error) {
            Button(tr("common.done"), role: .cancel) {}
        }
    }

    private var symbols: some View {
        Section(tr("customize.icon")) {
            let names = Self.names.filter { query.isEmpty || $0.localizedCaseInsensitiveContains(query) }
            if names.isEmpty { Text(tr("customize.noIconsFound")).foregroundStyle(.secondary) }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44))]) {
                ForEach(names, id: \.self) { name in
                    Button { value = name } label: {
                        Text(verbatim: Phosphor.glyph(name))
                            .font(.custom("Phosphor", size: 23, relativeTo: .body))
                            .frame(minWidth: 44, minHeight: 44)
                            .background(.tint.opacity(value == name ? 0.15 : 0), in: .circle)
                    }
                    .buttonStyle(.borderless)
                    .accessibilityLabel(name)
                    .accessibilityAddTraits(value == name ? .isSelected : [])
                }
            }
        }
    }

    private static let names = Phosphor.icons.keys.sorted().filter {
        NoteIcon.catalog.resolve($0) == .phosphor($0)
    }

    private func save(_ icon: String?) {
        guard allowed else { error = true; return }
        do {
            try editor.change("_icon", to: icon, kind: .text)
            dismiss()
        } catch {
            self.error = true
        }
    }
}

struct NoteIconSheet: View {
    let editor: EditorSession
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            NoteIconEditor(editor: editor)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(tr("common.cancel")) { dismiss() }
                    }
                }
        }
        .id(editor.id)
    }
}
