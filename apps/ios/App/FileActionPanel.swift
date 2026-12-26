import SwiftUI

struct FileActionPanel: View {
    @Environment(Workspace.self) private var model
    @Environment(\.dismiss) private var dismiss
    let action: FileAction
    @State private var name = ""
    @State private var filename: NoteFilename?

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
                entry("sidebar.folder.name")
            case .rename(let path, let directory):
                entry(directory ? "sidebar.folder.newName" : "noteList.rename.nameLabel")
                    .onAppear {
                        name = action.filename
                        if !directory { filename = model.filename(for: path) }
                    }
            }
        }
        .releaseNoteKeyboard(model.editor)
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle(action.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(tr("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
            }
            if let confirmation {
                ToolbarItem(placement: .confirmationAction) {
                    Button(tr(confirmation)) { execute(trimmed) }
                        .disabled(!valid)
                        .accessibilityIdentifier("file.confirmName")
                }
            }
        }
        .disabled(model.busy)
        .interactiveDismissDisabled(model.busy)
        .presentationDetents(detents)
        .alert(tr("status.sync.error"), isPresented: showError) {
            model.errorButtons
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

    private var confirmation: String? {
        switch action {
        case .createFolder: "common.create"
        case .rename: "noteList.rename.confirm"
        case .move, .deleteFolder: nil
        }
    }

    private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var error: String? { filename?.validate(trimmed).errorKey }

    private var valid: Bool {
        error == nil && !trimmed.isEmpty && !trimmed.contains("/") && !trimmed.contains("\\")
    }

    private func entry(_ key: String) -> some View {
        Section {
            TextField(tr(key), text: $name)
                .textInputAutocapitalization(.never).autocorrectionDisabled()
                .accessibilityIdentifier("file.name")
            if let error { Text(tr(error)).font(.footnote).foregroundStyle(.red) }
        }
    }

    private func execute(_ input: String) {
        if var filename {
            filename.value = input
            model.rename(filename) { dismiss() }
        } else if case .move(let path, let destination, nil) = action.operation(input),
                  case .move = action {
            model.relocateNote(path, to: destination) { dismiss() }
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
        .disabled(model.busy)
        Button(tr("command.note.moveToFolder"), systemImage: "folder") {
            model.fileAction = .move(note.path)
        }
    }
}
