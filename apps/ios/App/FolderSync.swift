import Foundation

extension Workspace {
    var syncInteraction: SyncInteraction {
        SyncInteraction(hasPanel: !openPanels.isEmpty, editingForm: editor?.tools.editingForm == true,
                        choosingFile: fileAction != nil || linkedAsset != nil || saveAsset != nil)
    }

    func synchronize(choices: [String: String] = [:], automatic: Bool = false) {
        guard let vault = active, !busy, !syncing else { return }
        if automatic && syncInteraction.defersTransfer {
            scheduleIdle()
            return
        }
        if needsReview(resolvingFolder: !choices.isEmpty) {
            if !automatic { presented = .sync }
            return
        }
        if gitVault {
            runGit(automatic: automatic)
        } else if linked {
            perform("mobile.vaults.folderUnavailable", transferring: true) { [self] in
                try await syncFolder(vault, choices: choices, automatic: automatic)
            }
        }
    }

    private func needsReview(resolvingFolder: Bool) -> Bool {
        gitReview != nil || (review != nil && !resolvingFolder)
    }

    private func syncFolder(_ vault: Vault, choices: [String: String], automatic: Bool) async throws {
        syncing = true
        defer { syncing = false }
        if !automatic { recordFolderAction(choices) }
        do {
            let retrying = syncRecord.error != nil
            let recovered = try await applyRecovery()
            let revision = syncRecord.pendingRevision
            try await publish(vault, choices: choices, refresh: recovered || retrying)
            finishPublication(vault, revision: revision, automatic: automatic)
        } catch {
            await refreshAfterInterruption()
            failedSync(vault, kind: .folder(error))
            review = nil
            if !automatic { throw error }
        }
    }

    private func recordFolderAction(_ choices: [String: String]) {
        state.telemetry.capture(.folder(choices.isEmpty ? .sync : .resolveConflicts))
    }

    private func finishPublication(_ vault: Vault, revision: Int, automatic: Bool) {
        guard review != nil else { return completedSync(vault, revision: revision) }
        failedSync(vault, kind: .conflict)
        if !automatic { presented = .sync }
    }

    private func publish(_ vault: Vault, choices: [String: String], refresh: Bool) async throws {
        let sync = FolderPublication(home: home, root: vault.root)
        if review == nil, !choices.isEmpty { throw LinkedWorkspaceError.conflict }
        let index = FolderIndex(notes: library.notes, folders: folders, resources: indexedAssets)
        let result = try await sync.run(index: index, review: review, choices: choices) { [listRequests] reader in
            listRequests.preview.reader = reader
        }
        review = result.review
        let changed = result.needsRefresh || listRequests.preview.differs(from: library)
        if refresh || changed { try await reload() }
    }

    @discardableResult
    func recoverOperations() async throws -> VaultChange? {
        guard let change = try await operations?.recover() else { return nil }
        guard change.needsRefresh || change.preferencesUpdated else { return nil }
        try await reflect(change)
        if change.changedPaths.isEmpty { try await reload() }
        return change
    }

    private func applyRecovery() async throws -> Bool {
        guard let change = try await operations?.recover() else { return false }
        if change.preferencesUpdated { loadListPreferences() }
        if change.needsRefresh || change.preferencesUpdated { lastOperation = change }
        if !change.changedPaths.isEmpty { markChanged(Array(change.changedPaths)) }
        return change.needsRefresh
    }

    func refreshAfterInterruption() async {
        do {
            try await Task { [self] in
                if let vault = active, gitVault { try await git.recover(at: vault.root) }
                try await reload()
            }.value
        } catch {
            listRequests.preview.invalidate(in: self)
            failed = "mobile.sync.local"
        }
    }

    func reload(moved: [String: String] = [:]) async throws {
        guard let disk else { return }
        let snapshot = try await disk.snapshot()
        let content = await Task.detached { Self.index(snapshot) }.value
        library = content
        useMetadata(snapshot)
        reconcileEditor(disk: disk, moved: moved)
    }

    func refreshRemoval(_ paths: Set<String>) async throws {
        guard let disk else { throw WorkspaceFileError.externalChange }
        let version = libraryRevision
        let updated: Library
        do {
            updated = try await library.refreshing(paths, on: disk)
        } catch WorkspaceFileError.externalChange, WorkspaceFileError.invalidPath {
            // A renamed parent or a folder replacing a note needs a new inventory.
            guard self.disk === disk, version == libraryRevision else { throw WorkspaceFileError.externalChange }
            return try await reload()
        }
        guard self.disk === disk, version == libraryRevision else { throw WorkspaceFileError.externalChange }
        library = updated
        updateDefinitions()
        updateStartupList()
        reconcileEditor(disk: disk, moved: [:])
    }

    func refreshFlags(_ requests: [ListNoteReadback], checkingBytes: Bool = true) async throws {
        guard let disk else { throw WorkspaceFileError.externalChange }
        let notes = try await ListNoteReadback.readAll(requests, on: disk, checkingBytes: checkingBytes)
        if notes.count == 1, let note = notes.first {
            replace(note)
        } else {
            let version = libraryRevision
            let updated = await Task.detached { [library] in
                let paths = Set(notes.map(\.path))
                let unchanged = library.notes.filter { !paths.contains($0.path) }
                return Library(notes: unchanged + notes, files: library.fileSearch)
            }.value
            guard self.disk === disk, version == libraryRevision else { throw WorkspaceFileError.externalChange }
            library = updated
            updateDefinitions()
            updateStartupList()
        }
        if notes.contains(where: { $0.path == selected?.path }) { reconcileEditor(disk: disk, moved: [:]) }
    }

    private var editorRefreshBlocked: Bool {
        if busy || !foreground { return true }
        return syncInteraction.defersTransfer || editor?.needsSaveBeforeCreation == true
    }

    func resumeEditorRefresh() {
        guard deferredRefresh.resume(editor?.id, blocked: editorRefreshBlocked),
              let disk, editor?.failed != true else { return }
        reconcileEditor(disk: disk, moved: [:])
    }

    func run(
        _ action: @MainActor () async throws -> Void, during transfer: EditorSession?
    ) async throws {
        transfer?.beginTransfer()
        do {
            try await action()
        } catch is CancellationError {
            try await stopTransfer(transfer, cancelled: true)
            throw CancellationError()
        } catch {
            try await stopTransfer(transfer, cancelled: Task.isCancelled)
            throw error
        }
        try await stopTransfer(transfer, cancelled: Task.isCancelled)
    }

    private func stopTransfer(_ transfer: EditorSession?, cancelled: Bool) async throws {
        guard let transfer else { return }
        if cancelled {
            transfer.cancelTransfer()
            if editor === transfer { deferredRefresh.deferUntilDismissal(transfer.id) }
            if foreground { transfer.flushIfPending { [weak self] in self?.resumeEditorRefresh() } }
            return
        }
        try await transfer.endTransfer()
        reconcileAfterTransfer(transfer)
    }

    private func reconcileAfterTransfer(_ transfer: EditorSession) {
        guard editor === transfer, !transfer.needsSaveBeforeCreation,
              !transfer.hasConflict, !transfer.failed, let disk else { return }
        if !foreground || syncInteraction.defersTransfer {
            deferredRefresh.deferUntilDismissal(transfer.id)
        } else {
            reconcileEditor(disk: disk, moved: [:])
        }
    }

    private func shouldDeferReconcile(_ session: EditorSession) -> Bool {
        if !foreground || session.needsSaveBeforeCreation { return true }
        return syncing && syncInteraction.defersTransfer
    }

    private func reconcileEditor(disk: VaultDisk, moved: [String: String]) {
        guard let previous = selected, let session = editor else { return }
        if shouldDeferReconcile(session) {
            if !session.hasLiveInput { deferredRefresh.deferUntilDismissal(session.id) }
            return
        }
        let destination = moved[previous.path] ?? previous.path
        guard let updated = library[destination] else { return closeMissingEditor() }
        if keepEditor(session, previous: previous, updated: updated, on: disk) { return }
        restoreEditor(updated, disk: disk)
    }

    private func keepEditor(_ session: EditorSession, previous: Note, updated: Note, on disk: VaultDisk) -> Bool {
        if updated.path != previous.path { return session.keepFindAfterRename(updated, on: disk) }
        return updated.source.utf8.elementsEqual(previous.source.utf8)
    }

    private func closeMissingEditor() {
        editor = nil
        if pages.last == .editor { pages = [.list] }
    }

    private func restoreEditor(_ note: Note, disk: VaultDisk) {
        let replacement = EditorSession(note: note, disk: disk)
        if editor?.raw == true && !replacement.raw { replacement.toggleSource() }
        replacement.reading = editor?.reading == true && replacement.canToggleReading
        replacement.inspector = editor?.inspector == true
        display(replacement, reveal: false)
    }
}
