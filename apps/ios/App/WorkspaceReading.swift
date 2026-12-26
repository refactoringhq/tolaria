import SwiftUI

extension Workspace {
    func cancelNoteSelection() {
        readRequest?.cancel()
        listRequests.cancelNoteSelection()
    }

    func open(_ note: Note, query: String = "") {
        if busy {
            readRequest?.cancel()
            listRequests.open(note, query: query, in: self)
            return
        }
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            try await read(note, query: query)
            rememberVisit(note.path, query: query)
        }
    }

    func read(_ note: Note, query: String = "", backward: Bool? = nil) async throws {
        guard let disk, let request = readRequest else { throw CancellationError() }
        try request.check()
        if selected?.path == note.path {
            presented = nil
            withAnimation { pages = [.list, .editor] }
            return
        }
        let source: String
        do {
            source = try await request.load { try await Self.sample(note.path, from: disk) }
        } catch {
            try request.check()
            if let vault = active {
                failedRead = ReadRetry(vault: vault.id, path: note.path, query: query, backward: backward)
            }
            throw error
        }
        try request.check()
        try await discardPristine()
        try request.check()
        let exact = Note(path: note.path, source: source, modified: note.modified, created: note.created)
        if !exact.source.utf8.elementsEqual(note.source.utf8) { replace(exact) }
        display(EditorSession(note: exact, disk: disk))
    }

    nonisolated private static func sample(_ path: String, from disk: VaultDisk) async throws -> String {
        #if DEBUG
        let setting = ProcessInfo.processInfo.environment["TOLARIA_READ_DELAY_MS"]
        if let delay = Int(setting ?? ""), (1...30_000).contains(delay) {
            try await Task.sleep(for: .milliseconds(delay))
        }
        #endif
        return try await disk.readSelection(path)
    }

    func travel(backward: Bool) {
        perform("mobile.editor.readFailed", reading: NoteReadRequest()) { [self] in
            let leaving = selected?.path
            var proposed = history
            guard let target = backward ? proposed.back() : proposed.forward() else { return }
            if let path = target.path, let note = library[path] {
                try await read(note, backward: backward)
            } else {
                try await discardPristine()
                editor = nil
                pages = [.list]
            }
            if let leaving, library[leaving] == nil {
                proposed.reconcile(moved: [:], deleted: [leaving])
            }
            scope = target.scope
            showArchived = target.archived
            history = proposed
        }
    }
}
