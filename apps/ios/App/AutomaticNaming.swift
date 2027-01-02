import Foundation

/// Body edits update the revision without postponing a stable heading.
@MainActor
final class AutomaticNaming {
    struct Operation {
        let move: NoteMove
        let live: Bool
    }

    private struct Pending {
        var request: AutomaticFilename
        let task: Task<Void, Never>
    }

    private var waiting: [String: Pending] = [:]
    // Workspace sets this before flushing the draft and clears it on every exit.
    var moving: NoteMove?

    func reset() {
        for pending in waiting.values { pending.task.cancel() }
        waiting.removeAll()
    }

    func saved(_ note: Note, in model: Workspace) {
        let path = note.path
        guard model.state.settings.autoRename, let request = AutomaticFilename(note) else {
            waiting.removeValue(forKey: path)?.task.cancel()
            return
        }
        if waiting[path]?.request.heading == request.heading {
            waiting[path]?.request = request
            return
        }
        waiting[path]?.task.cancel()
        waiting[path] = Pending(request: request, task: schedule(path, in: model))
    }

    private func schedule(_ path: String, in model: Workspace) -> Task<Void, Never> {
        Task { [weak self, weak model] in
            do {
                try await Task.sleep(for: .milliseconds(2_500))
                while let request = self?.waiting[path]?.request, model?.defersAutomaticName(request) == true {
                    try await Task.sleep(for: .milliseconds(500))
                }
            } catch { return }
            guard !Task.isCancelled, let model, let next = self?.waiting.removeValue(forKey: path) else { return }
            self?.submit(next.request, in: model)
        }
    }

    private func submit(_ request: AutomaticFilename, in model: Workspace) {
        guard model.canNameAutomatically, let vault = model.active?.id,
              let move = request.move(in: model.library, vault: vault, unavailable: model.folders + model.assets)
        else { return }
        let live = model.selected?.path == move.note.path && !request.mayRewriteLinks
        model.perform(naming: Operation(move: move, live: live)) {
            try await self.run(move, request: request, in: model, session: live ? model.editor : nil)
        }
    }

    private func run(
        _ move: NoteMove, request: AutomaticFilename, in model: Workspace, session: EditorSession?
    ) async throws {
        defer { session?.namingOperation = nil }
        guard model.state.settings.autoRename, move.target.current(in: model.active?.id, library: model.library)
        else { return }
        // Let TextKit accept input, but hold disk writes until the move has a receipt.
        session?.namingOperation = model.operation
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_DELAY_AUTO_NAME"] == "1" {
            try await Task.sleep(for: .seconds(3))
        }
        #endif
        if let session, AutomaticFilename(session.currentNote())?.heading != request.heading { return }
        try await apply(move, in: model)
        // The list queue reports accepted submissions through failedWrite.
        if let session { await recover(move, in: model, session: session) }
    }

    private func apply(_ move: NoteMove, in model: Workspace) async throws {
        #if DEBUG && targetEnvironment(simulator)
        let original = model.operations
        if let original, ProcessInfo.processInfo.environment["TOLARIA_INTERRUPT_AUTO_NAME"] == "1" {
            model.operations = VaultOperations(root: original.root, home: original.home) { _ in
                throw CocoaError(.fileWriteUnknown)
            }
        }
        defer { model.operations = original }
        #endif
        try await model.apply(ListWrite(edit: .move(move)))
    }

    private func recover(_ move: NoteMove, in model: Workspace, session: EditorSession) async {
        guard let write = model.failedWrite, let record = write.accepted, case .move(let target) = write.edit,
              target.note.path == move.note.path, target.destination == move.destination else { return }
        guard model.lastOperation?.completedSubmission != record else { return }
        // InterruptedSubmission means this exact move is journaled. Even if
        // recovery fails now, VaultDisk.save must finish it before writing.
        session.adoptAutomaticName(move)
        let failure = model.failed
        model.failed = nil
        guard let receipt = try? await model.recoverOperations(), receipt.completedSubmission == record,
              case .finished(let feedback) = try? move.recovered(receipt, library: model.library) else {
            model.failed = failure
            model.failedWrite = write
            return
        }
        model.state.telemetry.capture(.noteAutoNamed)
        await write.finish(in: model, notice: feedback)
    }

    func published(_ change: VaultChange, in model: Workspace) {
        guard let moving, change.moved == [moving.note.path: moving.destination], !change.resumedAction else { return }
        model.state.telemetry.capture(.noteAutoNamed)
        guard model.selected?.path == moving.note.path else { return }
        let bytes = change.relocatedContent ?? Data(moving.note.source.utf8)
        if bytes.elementsEqual(moving.note.source.utf8) { model.editor?.adoptAutomaticName(moving) }
    }
}

private extension Workspace {
    var canNameAutomatically: Bool {
        state.loaded && state.settings.autoRename && state.failure == nil && failed == nil && failedWrite == nil
    }

    var namingBlocked: Bool {
        busy || syncing || !foreground || state.saving
    }

    private var interactionPending: Bool {
        presented != nil || syncInteraction.defersTransfer || !listRequests.writes.isEmpty
    }

    func defersAutomaticName(_ request: AutomaticFilename) -> Bool {
        // The reference is intentionally stationary while another note is being edited.
        if comparison?.reference.path == request.note.path ||
            failedComparison?.request.referencePath == request.note.path {
            return true
        }
        guard canNameAutomatically, request.matches(library) else { return false }
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_NAME_IN_NEIGHBORHOOD"] == "1",
           scope != .neighborhood(request.note.path) { return true }
        #endif
        return namingBlocked || interactionPending || editorBlocksNaming(request)
    }

    private func editorBlocksNaming(_ request: AutomaticFilename) -> Bool {
        guard let editor else { return false }
        if editor.failed || editor.inspector { return true }
        if editor.hasLiveInput { return true }
        return editor.focused && request.waitsForFocusToEnd(in: editor.note.path)
    }
}

private extension AutomaticFilename {
    func matches(_ library: Library) -> Bool {
        library[note.path]?.source.utf8.elementsEqual(note.source.utf8) == true
    }

    func waitsForFocusToEnd(in path: String) -> Bool {
        path != note.path || mayRewriteLinks
    }

    // Relative and self links may change the source. Wait for Done in that case.
    var mayRewriteLinks: Bool { note.source.contains("[[") || note.source.contains("](") }
}
