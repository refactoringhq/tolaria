import SwiftUI

extension Workspace {
    func execute(
        _ action: @escaping @MainActor () throws -> VaultOperation, completion: @escaping @MainActor () -> Void = {}
    ) {
        perform { [self] in
            do {
                try await applyOperation(action)
                completion()
            } catch RelationshipCollision.occupied(let note) {
                replace(note)
                failed = "workspace.action.nameAlreadyExists"
            } catch RelationshipCollision.changed {
                failed = "mobile.native.historyConflict"
            }
        }
    }

    /// The caller holds the workspace mutation slot and has settled the active draft.
    func applyOperation(_ action: @MainActor () throws -> VaultOperation) async throws {
        try await recoverOperations()
        try await submit(try action())
    }

    func apply(_ write: ListWrite, retrying: Bool = false) async throws {
        guard active?.id == write.edit.target.vault else { return }
        let recovered: VaultChange?
        do {
            recovered = try await recoverOperations()
            if retrying { try await refresh(for: write, recovered: recovered) }
            try await listRequests.writes.restoreOrder(for: write, in: self)
        } catch {
            return try offerRetry(write, after: error)
        }
        let ready = try await listRequests.writes.nextPreparedEdit(on: disk, indexed: library)
        try await finish(ready?.write ?? write, recovered: recovered, sample: ready?.sample)
    }

    private func finish(_ write: ListWrite, recovered: VaultChange?, sample: FlagReads.Ready?) async throws {
        let step: ListEdit.Step
        do {
            // A background refresh or a failed reload may have consumed the
            // journal already. Only the exact latest submission can match.
            step = try write.edit.resolve(in: active?.id, library: library, accepted: write.accepted,
                                          after: recovered ?? lastOperation)
        } catch is FlagEdit.Changed {
            failed = "mobile.sync.stale"
            if case .move = write.edit {
                var invalid = write
                invalid.stale = true
                failedWrite = invalid
            }
            return
        } catch is NotePropertyError {
            failed = "inspector.empty.invalidProperties"
            return
        }
        switch step {
        case .submit(let operation): try await submit(operation, retry: write, sample: sample)
        case .finished(let notice): await write.finish(in: self, notice: notice)
        case .unchanged: break
        }
    }

    private func refresh(for write: ListWrite, recovered: VaultChange?) async throws {
        if let members = write.edit.orderReadback {
            try await refreshFlags(members, checkingBytes: false)
            if let change = lastOperation, let id = write.accepted, change.completedSubmission == id {
                listRequests.writes.verified(change)
            }
            return
        }
        guard recovered == nil else { return }
        try await refreshSubmission(write)
    }

    private func refreshSubmission(_ write: ListWrite) async throws {
        if let record = write.accepted, let change = lastOperation, change.completedSubmission == record {
            // Acknowledgment needs the actual bytes. resolve() then checks
            // the receipt and reports a stale note without replaying the edit.
            try await refreshResult(change, acknowledging: true)
            listRequests.writes.verified(change)
        } else if case .delete(let selection) = write.edit, write.accepted == nil {
            try await refreshRemoval(Set(selection.notes.map(\.path)))
        } else if case .flag(let flag) = write.edit, write.accepted == nil {
            try await refreshFlags([ListNoteReadback(flag.note)], checkingBytes: false)
        } else if let batch = FlagBatch(write.edit), write.accepted == nil {
            try await refreshFlags(batch.flags.map { ListNoteReadback($0.note) }, checkingBytes: false)
        } else {
            try await reload()
        }
    }

    // Closing a failed move never authorizes another write. A completed
    // rename still needs to point the editor at the file now on disk.
    func dismissFailure(_ write: ListWrite?) {
        failed = nil
        defer {
            if !listRequests.writes.isEmpty { listRequests.resume(in: self) }
            if incoming != nil { processIncomingLink() }
        }
        guard let write else { return }
        switch write.edit {
        case .flag, .bulk, .delete, .reorder, .moveNotes: reconcileDismissedWrite(write)
        case .move(let move): dismissMove(move, write: write)
        }
    }

    private func dismissMove(_ move: NoteMove, write: ListWrite) {
        if write.stale { return write.completion() }
        guard let record = write.accepted else { return }
        write.completion()
        guard active?.id == move.vault else { return }
        guard let change = lastOperation, change.completedSubmission == record else {
            return retireEditor(for: move)
        }
        perform { [self] in
            do {
                try await refreshViews(after: change)
            } catch {
                retireEditor(for: move)
                throw error
            }
        }
    }

    // Done may acknowledge a durable change, never submit the failed action.
    private func reconcileDismissedWrite(_ write: ListWrite) {
        guard let record = write.accepted, active?.id == write.edit.target.vault else { return }
        perform { [self] in
            do {
                try await acknowledge(write, record: record)
                write.completion()
            } catch {
                if case .flag(let flag) = write.edit { listRequests.writes.discardFlags(dependingOn: flag) }
                throw error
            }
        }
    }

    private func acknowledge(_ write: ListWrite, record: UUID) async throws {
        try checkAcknowledgement()
        let recovered = try await recoverOperations()
        try await refresh(for: write, recovered: recovered)
        guard let change = lastOperation, change.completedSubmission == record else { throw FlagEdit.Changed() }
        try write.verifyDismissal(change, library: library)
        listRequests.writes.advance(after: write.edit, in: self)
    }

    private func retireEditor(for move: NoteMove) {
        guard selected?.path == move.note.path, editor?.hasLiveInput != true else { return }
        editor = nil
        pages = [.list]
        history.replaceCurrent(with: Location(scope: scope, path: nil, archived: showArchived))
    }

    private func offerRetry(_ write: ListWrite, after error: Error) throws {
        let retry = try write.retry(after: error)
        failed = retry.accepted == nil ? "mobile.vaults.saveFailed" : "mobile.vaults.folderReadFailed"
        failedWrite = retry
    }

    private func submit(
        _ operation: VaultOperation, retry: ListWrite? = nil, sample: FlagReads.Ready? = nil
    ) async throws {
        guard let operations, let disk else { throw WorkspaceFileError.externalChange }
        if let retry, let batch = ListReadBatch(retry.edit, indexed: library) {
            return try await submitBatch(batch, operation: operation, write: retry, sample: sample)
        }
        let change: VaultChange
        do {
            if operation.affectsPaths { try await preserveExclusions() }
            let snapshot = try await disk.snapshot()
            try checkRelationshipDestination(of: operation, in: snapshot)
            try verifyContents(snapshot)
            if retry != nil { try checkListInterruption() }
            change = try await operations.perform(operation, expecting: snapshot, trackSubmission: retry != nil)
        } catch {
            guard let retry else { throw error }
            return try offerRetry(retry, after: error)
        }
        try await confirm(operation, change: change, retry: retry)
    }

    private func submitBatch(
        _ batch: ListReadBatch, operation: VaultOperation, write: ListWrite, sample: FlagReads.Ready?
    ) async throws {
        guard let operations, let disk else { throw WorkspaceFileError.externalChange }
        let prepared: PreparedListEdit
        let change: VaultChange
        do {
            if let sample {
                prepared = try sample.value.get()
            } else {
                prepared = try await PreparedListEdit(batch, on: disk)
            }
            if case .deletion = batch { try await preserveExclusions() }
            try checkListInterruption()
            change = try await operations.perform(prepared)
        } catch {
            return try offerRetry(write, after: error)
        }
        try await confirm(operation, change: change, retry: write)
    }

    private func confirm(_ operation: VaultOperation, change: VaultChange, retry: ListWrite?) async throws {
        do {
            try await reflect(change)
        } catch {
            // The edit is durable. Retry may refresh this exact record only.
            guard var retry, !change.resumedAction, let record = change.completedSubmission else { throw error }
            retry.accepted = record
            return try offerRetry(retry, after: error)
        }
        guard !change.resumedAction else { throw WorkspaceFileError.externalChange }
        let notice = VaultFeedback(operation, result: change)
        if let retry {
            await retry.finish(in: self, notice: notice)
        } else {
            feedback = notice
        }
    }

    #if DEBUG
    private static var interruptFlag = ProcessInfo.processInfo.environment["TOLARIA_FAIL_FIRST_FLAG_WRITE"] == "1"
    private static var interruptRefresh = ProcessInfo.processInfo.environment["TOLARIA_FAIL_FIRST_LIST_REFRESH"] == "1"
    #endif
    func undo(redo: Bool = false, notice: UUID? = nil, reviewed: EditHistory.Target? = nil) {
        guard let operations else { return }
        perform { [self] in
            if let notice, feedback?.id != notice { return }
            try await preserveExclusions()
            let change: VaultChange
            do {
                if let reviewed {
                    change = try await operations.applyHistory(reviewed)
                } else {
                    change = redo ? try await operations.redo() : try await operations.undo()
                }
            } catch WorkspaceFileError.externalChange {
                failed = "mobile.native.historyConflict"
                return
            }
            try await reflect(change)
        }
    }

    private func checkAcknowledgement() throws {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TOLARIA_FAIL_FAVORITE_ACK"] == "1" {
            throw CocoaError(.fileReadUnknown)
        }
        #endif
    }

    private func checkListInterruption() throws {
        #if DEBUG
        defer { Self.interruptFlag = false }
        if Self.interruptFlag { throw WorkspaceFileError.externalChange }
        #endif
    }

    func verifyContents(_ snapshot: VaultSnapshot) throws {
        let documents = snapshot.files.filter { $0.path.isMarkdownPath }
        guard documents.count == library.notes.count, folders == snapshot.folders else {
            throw WorkspaceFileError.externalChange
        }
        for file in documents {
            guard let source = file.source, let note = library[file.path],
                  note.source.utf8.elementsEqual(source.utf8) else { throw WorkspaceFileError.externalChange }
        }
        let resources = snapshot.files.map(\.path).filter { !$0.isMarkdownPath }
        guard Set(resources) == Set(assets) else { throw WorkspaceFileError.externalChange }
    }

    func reflect(_ change: VaultChange) async throws {
        lastOperation = change
        automaticNames.published(change, in: self)
        if change.preferencesUpdated { loadListPreferences() }
        guard !change.changedPaths.isEmpty else { return }
        history.reconcile(moved: change.moved, deleted: change.deleted)
        markChanged(Array(change.changedPaths))
        do {
            try await readPublishedChange(change)
        } catch {
            listRequests.writes.invalidateFavoriteOrder(after: change)
            throw error
        }
    }

    private func readPublishedChange(_ change: VaultChange) async throws {
        #if DEBUG
        if Self.interruptRefresh, change.completedSubmission != nil {
            Self.interruptRefresh = false
            throw CocoaError(.fileReadUnknown)
        }
        #endif
        try await refreshResult(change)
    }

    private func refreshResult(_ change: VaultChange, acknowledging: Bool = false) async throws {
        if !change.localFlags.isEmpty, !change.recoveredStorage {
            return try await refreshFlags(change.localFlags, checkingBytes: !acknowledging)
        }
        try await refreshViews(after: change)
    }

    private func refreshViews(after change: VaultChange) async throws {
        let priorType = selectedType
        let previousNames = collectionNames
        if !change.noteRemovalPaths.isEmpty, !change.recoveredStorage {
            try await refreshRemoval(change.noteRemovalPaths)
        } else {
            try await reload(moved: change.moved)
        }
        history.relabel(previousNames.changes(to: collectionNames, moved: change.moved))
        followType(priorType, change: change)
        switch scope {
        case .folder(let name): scope = relocated(name, by: change, using: CollectionScope.folder)
        case .neighborhood(let path): scope = relocated(path, by: change, using: CollectionScope.neighborhood)
        default: break
        }
        reopenRestoredNote(change.restoredNote)
        history.visit(Location(scope: scope, path: selected?.path, archived: showArchived))
    }

    private func reopenRestoredNote(_ path: String?) {
        guard pages.last == .list, !listRequests.hasPendingNavigation else { return }
        guard editor == nil, presented == nil, openPanels.isEmpty,
              fileAction == nil, linkedAsset == nil, incoming == nil else { return }
        guard let path, let note = library[path], note.type != "Type", let disk else { return }
        display(EditorSession(note: note, disk: disk))
    }

    private var collectionNames: CollectionNames {
        CollectionNames(types: Array(definitions.values), views: savedViews)
    }

    private func relocated(
        _ key: String, by change: VaultChange, using destination: (String) -> CollectionScope
    ) -> CollectionScope {
        if change.deleted.contains(key) { return .all }
        return destination(change.moved[key] ?? key)
    }
}

private extension VaultOperation {
    var affectsPaths: Bool {
        switch self {
        case .editType, .move, .moveNotes, .delete, .bulk, .savedView: true
        case .revision(let change): change.title != nil
        case .createFolder, .favorites: false
        }
    }
}

enum FileAction: Identifiable {
    case createFolder(String?)
    case rename(String, folder: Bool)
    case move(String, preview: PreparedFile? = nil)

    var id: String { title + (path ?? "") }

    var title: String {
        switch self {
        case .createFolder: tr("sidebar.action.createFolder")
        case .rename(_, let folder): tr(folder ? "sidebar.action.renameFolder" : "noteList.rename.title")
        case .move(_, let preview): tr(preview == nil ? "command.note.moveToFolder" : "mobile.native.moveFile")
        }
    }

    var path: String? {
        switch self {
        case .createFolder(let path): path
        case .rename(let path, _), .move(let path, _): path
        }
    }

    var folder: String {
        if case .createFolder(let parent) = self { return parent ?? "" }
        return ((path ?? "") as NSString).deletingLastPathComponent
    }

    var filename: String { ((path ?? "") as NSString).lastPathComponent }

    func operation(_ value: String) -> VaultOperation {
        switch self {
        case .createFolder: return .createFolder(path: joined(folder, value))
        case .rename(let path, let directory):
            let ext = directory || value.isMarkdownPath ? "" : (path.markdownSuffix ?? ".md")
            return .move(from: path, to: joined(folder, value + ext))
        case .move(let path, let preview): return .move(from: path, to: joined(value, filename), preview: preview)
        }
    }

    private func joined(_ directory: String, _ name: String) -> String {
        directory.isEmpty ? name : directory + "/" + name
    }
}
