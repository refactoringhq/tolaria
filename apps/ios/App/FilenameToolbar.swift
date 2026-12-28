import SwiftUI

struct FilenameToolbar: ToolbarContent {
    @Environment(Workspace.self) private var model
    @Binding var draft: NoteFilename
    let close: @MainActor () -> Void

    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(tr("common.cancel"), phosphor: "x", action: close)
                .labelStyle(.iconOnly)
                .keyboardShortcut(.cancelAction)
                .accessibilityIdentifier("editor-filename-cancel")
        }
        ToolbarItem(placement: .principal) {
            FilenameInput(name: $draft.value, toolbar: true, submit: save)
                .frame(minWidth: 120, idealWidth: 260, minHeight: 44)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(tr("common.save"), phosphor: "check", action: save)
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

/// Use the same first-edit selection in the note toolbar and the Properties form.
/// Selecting the full value also accepts a pasted name with its own extension.
struct FilenameInput: UIViewRepresentable {
    @Binding var name: String
    var toolbar = false
    let submit: () -> Void

    func makeUIView(context: Context) -> Field {
        let field = Field()
        field.placeholder = tr("noteList.rename.nameLabel")
        field.accessibilityLabel = field.placeholder
        field.accessibilityIdentifier = toolbar ? "editor-filename-input" : "file.name"
        field.borderStyle = toolbar ? .roundedRect : .none
        field.font = .preferredFont(forTextStyle: .body)
        field.adjustsFontForContentSizeCategory = true
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.returnKeyType = .done
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        field.addTarget(field, action: #selector(Field.changed), for: .editingChanged)
        field.delegate = field
        return field
    }

    func updateUIView(_ field: Field, context: Context) {
        field.name = $name
        field.submit = submit
        field.isEnabled = context.environment.isEnabled
        if field.markedTextRange == nil && field.text != name { field.text = name }
    }

    final class Field: UITextField, UITextFieldDelegate {
        var name: Binding<String>?
        var submit: (() -> Void)?
        private var started = false

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard window != nil, !started else { return }
            DispatchQueue.main.async { [weak self] in
                guard let self, window != nil, !started, !isFirstResponder, becomeFirstResponder() else { return }
                started = true
                selectedTextRange = textRange(from: beginningOfDocument, to: endOfDocument)
            }
        }

        @objc func changed() {
            name?.wrappedValue = text ?? ""
        }

        func textFieldShouldReturn(_ textField: UITextField) -> Bool {
            if markedTextRange == nil { submit?() }
            return false
        }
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
