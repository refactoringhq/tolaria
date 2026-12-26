import SwiftUI

struct FilenameToolbar: ToolbarContent {
    @Environment(Workspace.self) private var model
    @Binding var draft: NoteFilename
    let close: @MainActor () -> Void
    @FocusState private var focused: Bool

    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel"), systemImage: "xmark", action: close)
                .labelStyle(.iconOnly)
                .keyboardShortcut(.cancelAction)
                .accessibilityIdentifier("editor-filename-cancel")
        }
        ToolbarItem(placement: .principal) {
            TextField(tr("noteList.rename.nameLabel"), text: $draft.value)
                .focused($focused)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
                .frame(minWidth: 120, idealWidth: 260, minHeight: 44)
                .accessibilityIdentifier("editor-filename-input")
                .submitLabel(.done)
                .onSubmit(save)
                .task { focused = true }
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), systemImage: "checkmark", action: save)
                .labelStyle(.iconOnly)
                .disabled(draft.status.errorKey != nil || model.busy)
                .accessibilityIdentifier("editor-filename-save")
        }
    }

    private func save() {
        guard !model.busy, draft.status.errorKey == nil else { return }
        model.rename(draft, completion: close)
    }
}

extension NoteFilename.Status {
    var errorKey: String? {
        switch self {
        case .invalid: "save.error.invalidPath"
        case .collision: "workspace.action.nameAlreadyExists"
        case .same, .rename: nil
        }
    }
}

extension Workspace {
    func filename(for path: String) -> NoteFilename {
        state.telemetry.capture(.editor(.filename))
        return NoteFilename(path, occupied: library.notes.map(\.path) + assets + folders)
    }

    func renameToTitle(_ note: Note) {
        var title = note.title
        if let editor, editor.note.path == note.path {
            guard editor.finishComposition() else { return }
            title = editor.currentNote().title
        }
        let draft = filename(for: note.path)
        rename(draft.path, status: draft.fromTitle(title), completion: {})
    }

    func rename(_ draft: NoteFilename, completion: @escaping @MainActor () -> Void) {
        rename(draft.path, status: draft.status, completion: completion)
    }

    private func rename(_ path: String, status: NoteFilename.Status, completion: @escaping @MainActor () -> Void) {
        if let key = status.errorKey {
            failed = key
        } else if let destination = status.destination {
            execute({ .move(from: path, to: destination) }, completion: completion)
        } else {
            completion()
        }
    }
}
