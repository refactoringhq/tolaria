import Foundation

/// While Files owns the write barrier a tap can present a read-only editor.
/// The ordinary open remains queued until this particular selection succeeds.
@MainActor
final class FolderPreview {
    var reader: FolderReader?
    private var reading: Task<Void, Never>?
    private weak var presented: EditorSession?

    func open(_ note: Note, in model: Workspace, accepted: @escaping @MainActor () -> Void) {
        guard let reader, allowsPreview(model, reader: reader) else { return }
        if let current = model.editor, current.note.path == note.path {
            accepted()
            model.display(current)
            return
        }
        let prior = model.editor?.id
        let vault = model.active?.id
        reading = Task { [weak self, weak model] in
            let sample = await Task.detached(priority: .userInitiated) { try? reader.read(note.path) }.value
            guard !Task.isCancelled, let self, let model, let sample else { return }
            guard model.editor?.id == prior, model.active?.id == vault else { return }
            guard allowsPreview(model, reader: reader), let disk = model.disk else { return }
            let exact = Note(path: note.path, source: sample, modified: note.modified, created: note.created)
            let session = EditorSession(note: exact, disk: disk)
            session.suspended = true
            presented = session
            reading = nil
            accepted()
            model.display(session)
        }
    }

    private func allowsPreview(_ model: Workspace, reader: FolderReader) -> Bool {
        guard model.busy, model.syncing, model.linked, !model.gitVault else { return false }
        guard reader.active, reader.root.standardizedFileURL == model.active?.root.standardizedFileURL else {
            return false
        }
        guard model.editor?.canLeaveDuringMerge != false else { return false }
        return model.failed == nil && model.openPanels.isEmpty
    }

    func differs(from library: Library) -> Bool {
        guard let presented else { return false }
        let sample = presented.note
        return library[sample.path]?.source.utf8.elementsEqual(sample.source.utf8) != true
    }

    func invalidate(in model: Workspace) {
        guard let presented, model.editor === presented else { return }
        model.editor = nil
        model.pages = [.list]
        self.presented = nil
    }

    func cancel() {
        reading?.cancel()
        reading = nil
    }

    func finish() {
        cancel()
        reader = nil
        presented?.suspended = false
        presented = nil
    }
}
