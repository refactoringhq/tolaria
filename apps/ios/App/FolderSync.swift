import Foundation

private actor FolderSync {
    let store: LinkedWorkspaceStore
    let uri: String

    init(home: URL, root: URL) {
        store = LinkedWorkspaceStore(home: home)
        uri = root.absoluteString
    }

    func run(review: LinkedConflictReview?, choices: [String: String]) throws -> LinkedConflictReview? {
        let session = try store.session(uri)
        if let review { try session.resolveConflicts(review, choices: choices) }
        let result = try store.sync(uri)
        guard result["linked"] == true else { throw CocoaError(.fileNoSuchFile) }
        return result["conflict"] == true ? try session.reviewConflicts() : nil
    }
}

extension Workspace {
    func synchronize(choices: [String: String] = [:], automatic: Bool = false) {
        guard let vault = active, !busy, !syncing else { return }
        let unresolvedFolder = review != nil && choices.isEmpty
        if gitReview != nil || unresolvedFolder {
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

    private func syncFolder(_ vault: Vault, choices: [String: String], automatic: Bool) async throws {
        syncing = true
        defer { syncing = false }
        let revision = syncRecord.pendingRevision
        let sync = FolderSync(home: home, root: vault.root)
        if !automatic { state.telemetry.capture(.folder(choices.isEmpty ? .sync : .resolveConflicts)) }
        do {
            try await recoverOperations()
            review = try await sync.run(review: review, choices: choices)
            try await reload()
            if review != nil {
                failedSync(vault, kind: .conflict)
                if !automatic { presented = .sync }
            } else {
                completedSync(vault, revision: revision)
            }
        } catch {
            await refreshAfterInterruption()
            failedSync(vault, kind: .folder(error))
            review = nil
            if !automatic { throw error }
        }
    }

    func recoverOperations() async throws {
        guard let change = try await operations?.recover() else { return }
        if change.preferencesUpdated { loadListPreferences() }
        guard !change.changedPaths.isEmpty || change.preferencesUpdated else { return }
        lastOperation = change
        guard !change.changedPaths.isEmpty else { return }
        markChanged(Array(change.changedPaths))
        try await reload()
    }

    func refreshAfterInterruption() async {
        do {
            try await Task { [self] in
                if let vault = active, gitVault { try await git.recover(at: vault.root) }
                try await reload()
            }.value
        } catch { failed = "mobile.sync.local" }
    }

    func reload(moved: [String: String] = [:]) async throws {
        guard let disk else { return }
        let snapshot = try await disk.snapshot()
        let content = await Task.detached { Self.index(snapshot) }.value
        library = content
        useMetadata(snapshot)
        guard let previous = selected, editor?.hasLiveInput != true else { return }
        let destination = moved[previous.path] ?? previous.path
        guard let updated = content[destination] else {
            editor = nil
            pages = [.list]
            return
        }
        if destination != previous.path || !updated.source.utf8.elementsEqual(previous.source.utf8) {
            restoreEditor(updated, disk: disk)
        }
    }

    private func restoreEditor(_ note: Note, disk: VaultDisk) {
        let replacement = EditorSession(note: note, disk: disk)
        if editor?.raw == true && !replacement.raw { replacement.toggleSource() }
        replacement.reading = editor?.reading == true && replacement.canToggleReading
        replacement.inspector = editor?.inspector == true
        display(replacement, reveal: false)
    }
}
