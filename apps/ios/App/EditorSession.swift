import SwiftUI

@MainActor
@Observable
final class EditorSession: Identifiable {
    let id = UUID()
    let tools = NoteEditorTools()
    let fileActions = NativeFileActions()
    var export: NoteExport?
    var markdownCopy: UUID?
    var deleting = false
    var choosingIcon = false
    var reading = false
    @ObservationIgnored var readingOffset: CGFloat = 0
    @ObservationIgnored var readingLine: Int?
    @ObservationIgnored var readingLandmark: ReaderLandmark?
    private(set) var note: Note
    private(set) var raw = false
    private(set) var createdUntitled: Bool
    private(set) var pristine: Bool
    var focused: Bool
    var suspended = false
    var inspector = false
    var failed = false
    private(set) var hasConflict = false
    private(set) var suggestions = MarkdownCatalog()
    private var draft: DraftBuffer
    private var committed: Note
    private let disk: VaultDisk
    private var visibleBody: String
    #if DEBUG && targetEnvironment(simulator)
    @ObservationIgnored private var remainingInterruptions: Int = {
        guard UpdateRehearsal.enabled else { return 0 }
        return ProcessInfo.processInfo.environment["TOLARIA_FAIL_DRAFT_TWICE"] == "1" ? 2 : 1
    }()
    private static let holdTypingSave = UpdateRehearsal.enabled ||
        ProcessInfo.processInfo.environment["TOLARIA_HOLD_TYPING_SAVE"] == "1"
    #endif
    @ObservationIgnored private var transferring = false
    @ObservationIgnored private var pendingTransfer = TransferDraft.Pending()
    private var deferredSave: Bool { pendingTransfer.exists }
    @ObservationIgnored private var delay: Task<Void, Never>?
    @ObservationIgnored private var writing: Task<Void, Error>?
    @ObservationIgnored var namingOperation: Task<Void, Never>?
    @ObservationIgnored var didSave: ((Note, VaultChange?) -> Void)?

    init(note: Note, disk: VaultDisk, created: Bool = false) {
        self.note = note
        committed = note
        self.disk = disk
        createdUntitled = created
        focused = created
        pristine = created && NoteFactory.isBlankDraftBody(note.body)
        draft = DraftBuffer(path: note.path, original: note.source)
        visibleBody = note.body
        raw = note.invalidFrontmatter
        tools.session = self
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_TEST_TRANSFER"] == "1" { beginTransfer() }
        #endif
    }

    var source: String { draft.text }

    var text: String {
        get { raw ? draft.text : visibleBody }
        set {
            if !suspended { accept(newValue) }
        }
    }

    private func accept(_ value: String) {
        if raw {
            edit(value)
        } else {
            visibleBody = value
            edit(draft.sourceForBody(value))
        }
    }

    func finishComposition() -> Bool {
        guard let input = tools.editor?.input, input.markedTextRange != nil else { return true }
        guard !suspended, tools.editor?.sourceMode == raw else { return false }
        input.unmarkText()
        guard input.markedTextRange == nil else { return false }
        accept(input.text)
        return true
    }

    func insert(_ markup: String, at original: AttachmentInsertion) async throws {
        guard suspended, let change = original.proposal(for: text, raw: raw, markup: markup) else {
            throw WorkspaceFileError.externalChange
        }
        tools.importedCaret = change.selection
        accept(change.applying(to: text))
        try await flush()
    }

    func prepareSuggestions(notes: [Note], assets: [String]) async {
        let catalog = await Task.detached(priority: .userInitiated) { [path = note.path] in
            MarkdownCatalog(notes: notes, assets: assets, from: path)
        }.value
        if !Task.isCancelled { suggestions = catalog }
    }

    var canToggleReading: Bool { !raw && !note.displaysAsSheet && !suspended }
    var readingAction: String { reading ? "mobile.native.edit" : "mobile.native.read" }
    var readingSymbol: String { reading ? "pencil" : "eye" }

    func toggleReading() {
        guard canToggleReading, finishComposition() else { return }
        if tools.searching { tools.close() }
        focused = false
        checkpoint()
        reading.toggle()
    }

    func toggleSource() {
        guard !suspended, finishComposition() else { return }
        let updated = currentNote()
        guard !raw || !updated.invalidFrontmatter else { return }
        checkpoint()
        draft.rebindBody()
        visibleBody = updated.body
        note = updated
        reading = false
        raw.toggle()
    }

    func checkpointHistory(_ event: Notification) {
        // The notification center also receives edits from search fields and other notes.
        guard event.name == .NSUndoManagerDidUndoChange || event.name == .NSUndoManagerDidRedoChange,
              let manager = event.object as? UndoManager, let input = tools.editor?.input,
              manager === input.undoManager, input.markedTextRange == nil else { return }
        checkpoint()
    }

    private func checkpoint() {
        // An Undo back to the original bytes still needs to retire any transfer draft.
        guard draft.dirty || deferredSave else { return }
        Task { [weak self] in
            do { try await self?.flush() } catch { self?.failed = true }
        }
    }

    func applyReadingChange(_ change: ReadingChange) -> Bool {
        guard let revised = change.applied(to: source, writable: !raw && !suspended) else { return false }
        edit(revised)
        draft.rebindBody()
        note = currentNote()
        visibleBody = note.body
        return true
    }

    func change(_ key: String, to value: String?, kind: InspectorKind? = nil) throws {
        guard !suspended, finishComposition() else { throw WorkspaceFileError.externalChange }
        let updated = try currentNote().setting(key, to: value, kind: kind)
        edit(updated)
        draft.rebindBody()
        note = currentNote()
        visibleBody = note.body
    }

    var hasLiveInput: Bool {
        draft.dirty || tools.editor?.input?.markedTextRange != nil
    }

    var needsSaveBeforeCreation: Bool { hasLiveInput || writing != nil || deferredSave }

    var canLeaveDuringMerge: Bool {
        guard !hasLiveInput, !pristine, !deferredSave, writing == nil else { return false }
        return !hasConflict && !failed && !focused
    }
}

extension EditorSession {
    func beginTransfer() {
        transferring = true
    }

    func cancelTransfer() {
        transferring = false
    }

    func flushIfPending(completion: (@MainActor () -> Void)? = nil) {
        guard !transferring, !suspended, !hasConflict, !failed, draft.dirty || deferredSave else {
            completion?()
            return
        }
        Task { [weak self] in
            do { try await self?.flush() } catch { self?.failed = true }
            completion?()
        }
    }

    func endTransfer() async throws {
        transferring = false
        try await flush()
        try await retireDeferred()
    }

    private func retireDeferred() async throws {
        guard let version = pendingTransfer.version else { return }
        try await disk.clearDeferred(session: id)
        pendingTransfer.didClear(version)
    }

    private func preserveLatest() async throws {
        guard draft.dirty else { try await retireDeferred(); return }
        pendingTransfer.beginWrite()
        do {
            try await disk.deferWrite(path: draft.path, original: committed.source, text: draft.text, session: id)
        } catch {
            failed = true
            throw error
        }
    }

    func flush() async throws {
        delay?.cancel()
        await namingOperation?.value
        if transferring { try await preserveLatest(); return }
        try await settleOutstandingWrite()
        if transferring { try await preserveLatest(); return }
        guard let write = draft.prepare() else { return }
        let task = saveTask(write)
        writing = task
        try await task.value
        if draft.dirty { try await flush() }
        if !transferring { try await retireDeferred() }
    }

    private func settleOutstandingWrite() async throws {
        while let writing { try await writing.value }
        if deferredSave || hasConflict { try await preserveLatest() }
        while let writing { try await writing.value }
    }

    private func persist(_ write: DraftWrite) async throws -> VaultChange {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_SLOW_SAVE_PATH"] == draft.path {
            try await Task.sleep(for: .seconds(6))
        }
        if remainingInterruptions > 0 {
            remainingInterruptions -= 1
            throw CocoaError(.fileWriteOutOfSpace)
        }
        #endif
        return try await disk.save(write)
    }

    private func saveTask(_ write: DraftWrite) -> Task<Void, Error> {
        Task {
            defer { writing = nil }
            do {
                let change = try await persist(write)
                draft.finish(write, success: true)
                let saved = committed.revised(source: write.content, modified: Date())
                committed = saved
                if !draft.dirty { note = saved }
                didSave?(saved, change)
                failed = false
                hasConflict = false
            } catch {
                if case WorkspaceFileError.externalChange = error { hasConflict = true }
                draft.finish(write, success: false)
                failed = true
                try await preserveLatest()
                throw error
            }
        }
    }

    func keepBoth() async throws {
        guard hasConflict, suspended, writing == nil else { throw WorkspaceFileError.externalChange }
        delay?.cancel()
        let version = pendingTransfer.version
        let copy = try await disk.keepBoth(draft, session: id)
        if let version { pendingTransfer.didClear(version) }
        note = copy
        committed = copy
        draft = DraftBuffer(path: copy.path, original: copy.source)
        visibleBody = copy.body
        raw = raw || copy.invalidFrontmatter
        hasConflict = false
        failed = false
        didSave?(copy, nil)
    }

    private func edit(_ text: String) {
        guard !text.utf8.elementsEqual(draft.text.utf8) else { return }
        pristine = false
        draft.text = text
        delay?.cancel()
        #if DEBUG && targetEnvironment(simulator)
        // Let simulator tests isolate an explicit save from the typing timer.
        if Self.holdTypingSave { return }
        #endif
        delay = Task { [weak self] in
            do {
                try await Task.sleep(for: .milliseconds(250))
                self?.delay = nil
                try await self?.flush()
            } catch is CancellationError {
                return
            } catch {
                self?.failed = true
            }
        }
    }

    func represents(_ request: Note) -> Bool {
        draft.represents(request, displaying: note)
    }

    func currentNote() -> Note {
        committed.revised(source: draft.text, modified: note.modified)
    }
}

extension EditorSession {
    // A replacement session would dismiss the focused Find field and lose its match.
    func keepFindAfterRename(_ updated: Note, on disk: VaultDisk) -> Bool {
        guard tools.searching, suspended, self.disk === disk, !transferring, !deferredSave,
              writing == nil, !failed, !hasConflict else { return false }
        guard draft.followRename(from: note, to: updated) else { return false }
        committed = updated
        note = updated
        createdUntitled = false
        // Explicitly naming a blank note keeps it when leaving the editor.
        pristine = false
        return true
    }

    // The journal now owns the move. Keep the live draft and TextKit's undo stack.
    func adoptAutomaticName(_ move: NoteMove) {
        guard writing == nil, !deferredSave, draft.path == move.note.path,
              draft.relocate(to: move.destination, expecting: move.note.source) else { return }
        committed = Note(path: move.destination, source: committed.source,
                         modified: committed.modified, created: committed.created)
        note = currentNote()
        createdUntitled = false
    }
}
