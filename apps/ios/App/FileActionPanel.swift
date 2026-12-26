import SwiftUI

struct FileActionPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let action: FileAction
    @State private var name = ""
    @State private var filename: NoteFilename?
    @FocusState private var focused: Bool

    var body: some View {
        Form {
            switch action {
            case .move:
                folder("", name: model.active?.label ?? tr("menu.vault"))
                ForEach(model.folders, id: \.self) { path in folder(path, name: path) }
            case .deleteFolder(let path):
                Section {
                    Button(action.title, role: .destructive) { execute(path) }
                        .accessibilityIdentifier("folder.delete.confirm")
                } header: {
                    Text(path)
                } footer: {
                    Text(tr("mobile.native.deleteFolder"))
                    Text(tr("noteList.bulk.selectedCount")
                        .replacingOccurrences(of: "{count}", with: model.count(for: .folder(path)).formatted()))
                }
            case .createFolder:
                entry("sidebar.folder.name", button: "common.create")
            case .rename(let path, let directory):
                entry(directory ? "sidebar.folder.newName" : "noteList.rename.nameLabel",
                      button: "noteList.rename.confirm")
                    .onAppear {
                        name = action.filename
                        if !directory { filename = model.filename(for: path) }
                    }
            }
        }
        .navigationTitle(action.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(tr("common.cancel")) { dismiss() }
            }
        }
        .disabled(model.busy)
        .interactiveDismissDisabled(model.busy)
        .presentationDetents(detents)
        .alert(tr("status.sync.error"), isPresented: showError) {
            Button(tr("common.done")) { model.failed = nil }
        } message: { Text(tr(model.failed ?? "")) }
    }

    private var detents: Set<PresentationDetent> {
        if case .move = action { return [.medium, .large] }
        return [.medium]
    }

    private var showError: Binding<Bool> {
        Binding(get: { model.failed != nil }, set: { if !$0 { model.failed = nil } })
    }

    private func folder(_ path: String, name: String) -> some View {
        Button { execute(path) } label: {
            HStack {
                Label(name, systemImage: path.isEmpty ? "tray" : "folder")
                Spacer()
                if path == action.folder { Image(systemName: "checkmark") }
            }
        }
        .disabled(path == action.folder || protectedDestination(path))
    }

    private func protectedDestination(_ folder: String) -> Bool {
        guard case .move(_, .some) = action, !folder.isEmpty else { return false }
        return AssetReference(folder + "/" + action.filename)?.metadata != false
    }

    private func entry(_ key: String, button: String) -> some View {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let error = filename?.validate(trimmed).errorKey
        let valid = error == nil && !trimmed.isEmpty && !trimmed.contains("/") && !trimmed.contains("\\")
        return Section {
            TextField(tr(key), text: $name)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .accessibilityIdentifier("file.name")
                .focused($focused)
                .onSubmit { if valid { execute(trimmed) } }
            if let error { Text(tr(error)).font(.footnote).foregroundStyle(.red) }
            Button(tr(button)) { execute(trimmed) }.disabled(!valid)
        }
        .task { focused = true }
    }

    private func execute(_ input: String) {
        if var filename {
            filename.value = input
            model.rename(filename) { dismiss() }
        } else {
            model.execute({ action.operation(input) }, completion: { dismiss() })
        }
    }
}

struct NoteLocationActions: View {
    @Environment(Workspace.self) private var model
    let note: Note

    var body: some View {
        Button(tr("noteList.rename.title"), systemImage: "pencil") {
            model.fileAction = .rename(note.path, folder: false)
        }
        Button(tr("editor.filename.renameToTitle"), systemImage: "textformat") {
            model.renameToTitle(note)
        }
        .accessibilityIdentifier("editor-filename-title")
        Button(tr("command.note.moveToFolder"), systemImage: "folder") {
            model.fileAction = .move(note.path)
        }
    }
}
