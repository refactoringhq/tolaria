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
        guard let vault = active?.id, let original = renameSource(note) else { return }
        let status = filename(for: original.path).fromTitle(original.title)
        if let key = status.errorKey {
            failed = key
        } else if let destination = status.destination {
            let move = NoteMove(vault: vault, note: original, destination: destination)
            schedule(ListWrite(edit: .move(move)))
        }
    }

    // The title and the bytes to revalidate must come from the same revision.
    private func renameSource(_ note: Note) -> Note? {
        guard let editor, editor.note.path == note.path else { return note }
        guard editor.represents(note) else {
            failed = "mobile.sync.stale"
            return nil
        }
        guard editor.finishComposition() else { return nil }
        return editor.currentNote()
    }

    func rename(_ draft: NoteFilename, completion: @escaping @MainActor () -> Void) {
        if let key = draft.status.errorKey {
            failed = key
        } else if let destination = draft.status.destination {
            relocateNote(draft.path, to: destination, completion: completion)
        } else {
            completion()
        }
    }
}
