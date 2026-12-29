import os
import SwiftUI
import TolariaGit

extension Workspace {
    func startupLibrary() async throws -> VaultLibrary? {
        try await ReaderWork.run { [home] in
            try workspaceMutationLock.withLock {
                try VaultCatalogFile(home: home).read()?.library(home: home)
            }
        }
    }

    func recoverActiveCheckout() async throws {
        if let vault = try await startupLibrary()?.active, vault.repositoryURL != nil {
            try await git.recover(at: vault.root)
        }
    }

    func activate(_ vault: Vault, link: NoteLink? = nil) async throws {
        guard let store else { throw VaultLinkError.unavailableVault }
        if active == vault {
            presented = nil
            return
        }
        if vault.repositoryURL != nil { try await git.recover(at: vault.root) }
        let staged = try await store.prepareSwitch(to: vault, replacing: active, link: link)
        let content = await Task.detached { Self.index(staged.opening.snapshot) }.value
        try requireCurrentLink(link)
        let selected = try await store.select(staged) { [self] in
            try requireCurrentLink(link)
            try await discardPristine()
            try requireCurrentLink(link)
        }
        await install(vault, from: selected, prepared: staged.opening, content: content)
    }

    func forget(_ vault: Vault) {
        perform("mobile.vaults.catalogFailed") { [self] in
            let revised = try await ManagedVaults(home: home).forget(vault)
            state.telemetry.capture(.catalog(.forget, kind: vault.repositoryURL == nil ? .local : .git))
            reconcileRemoval(of: vault, in: revised)
        }
    }

    func setAlias(_ value: String, for vault: Vault) {
        perform("mobile.vaults.catalogFailed") { [self] in
            let updated = try await ManagedVaults(home: home).alias(value, for: vault)
            let current = updated.vaults.first { $0.id == active?.id }
            catalog = VaultLibrary(vaults: updated.vaults, active: current)
            if let current { operations = VaultOperations(root: current.root, home: home, alias: current.alias) }
        }
    }

    func clone(_ repository: String) {
        perform("mobile.vaults.requestFailed") { [self] in
            let remote = try GitHubRepository.normalizedURL(repository)
            let library = catalog
            let registered = try await Task.detached(priority: .userInitiated) {
                try RegisteredCheckout.find(remote, in: library.vaults, active: library.active)
            }.value
            try Task.checkCancellation()
            if let existing = registered {
                try await activate(existing)
                return
            }
            cloning = true
            defer { cloning = false; progress = nil }
            let revised = try await download(repository)
            try await load(revised.library)
            state.telemetry.capture(.vaultCreated(.git))
            if let active, !revised.recovered { completedSync(active, revision: 0) }
        }
    }

    private func download(_ repository: String) async throws -> CloneResult {
        let start = ProcessInfo.processInfo.systemUptime
        let client = git
        let connection = account
        let send = progressHandler()
        var outcome = TelemetryEvent.Clone.success
        defer {
            let duration = ProcessInfo.processInfo.systemUptime - start
            state.telemetry.capture(.clone(outcome, duration: .init(seconds: duration)))
        }
        do {
            return try await ManagedVaults(home: home).clone(repository) { remote, root in
                let request = GitCloneRequest(
                    remote: remote, root: root, client: client, connection: connection, progress: send
                )
                try await request.run()
            }
        } catch {
            let rejected = error as? GitFailure == .authentication
            let reason: TelemetryEvent.Failure = rejected ? .denied : .init(account: error)
            outcome = Task.isCancelled ? .cancelled : .failed(reason, .repository)
            throw error
        }
    }

    private func progressHandler() -> GitProgressHandler {
        let id = UUID()
        progressID = id
        return { [weak self] update in
            Task { @MainActor in
                guard let self, self.busy, self.progressID == id else { return }
                self.progress = update
            }
        }
    }

    func commit(_ message: String, push: Bool) {
        guard !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            failed = "mobile.git.emptyCommitMessage"
            return
        }
        runGit(message: message, sync: push)
    }

    func runGit(
        message: String? = nil, sync: Bool = true, resolution: GitResolution? = nil,
        automatic: Bool = false, approval: GitUploadReview? = nil
    ) {
        guard let vault = active, let url = vault.repositoryURL else { return }
        guard state.gitModeReady else {
            if !automatic { presented = .sync }
            return
        }
        perform("mobile.sync.local", transferring: true) { [self] in
            captureGitAction(message, resolution: resolution, automatic: automatic)
            syncing = true
            defer { syncing = false; progress = nil; progressID = nil }
            do {
                try await recoverOperations()
                let revision = try await prepareGit(vault, message: message, approval: approval)
                if sync {
                    try await synchronizeGit(vault, url: url, revision: revision, resolution: resolution)
                }
            } catch let review as GitUploadReview {
                uploadReview = PendingUpload(vault: vault.id, review: review, message: message, sync: sync)
                failedSync(vault, kind: .local)
            } catch is CancellationError {
                await refreshAfterInterruption()
                state.patch(vault) { $0.interruptGit() }
                scheduleIdle()
            } catch {
                await refreshAfterInterruption()
                reportGitFailure(error, vault: vault, automatic: automatic)
            }
        }
    }

    private func captureGitAction(_ message: String?, resolution: GitResolution?, automatic: Bool) {
        let intent: TelemetryEvent.Git = message == nil ? .sync : .commit
        let kind: TelemetryEvent.Git = resolution == nil ? intent : .resolveConflicts
        state.telemetry.capture(.git(automatic ? .autoSync : kind))
    }

    private func prepareGit(_ vault: Vault, message: String?, approval: GitUploadReview?) async throws -> Int {
        try await state.persistHistory()
        let revision = syncRecord.pendingRevision
        let pending = syncRecord.pendingPaths.map(\.path)
        if let commit = try await checkpoint(vault, message: message, approval: approval) {
            state.patch(vault) { $0.recordCommit(commit, through: revision) }
        }
        uploadReview = nil
        // Record ignored files before checkout can replace the vault's ignore rules.
        let ignored = try await localFiles(in: vault, including: pending)
        guard let operations else { throw WorkspaceFileError.externalChange }
        _ = try await operations.retainPrivateFiles(ignored)
        state.patch(vault) { $0.classifyLocalFiles(ignored, through: revision) }
        try await state.persistHistory()
        return revision
    }

    private func checkpoint(_ vault: Vault, message: String?, approval: GitUploadReview?) async throws -> String? {
        if try await !git.isDirty(at: vault.root) {
            if message != nil { throw GitFailure.noChanges }
            return nil
        }
        guard !manualGit || message != nil else { throw GitFailure.dirty }
        state.patch(vault) { $0.phase = .checkpoint }
        let sha = try await commitReviewed(vault, message: message, approval: approval)
        if message != nil { state.telemetry.capture(.commitMade) }
        commitDraft = ""
        return sha
    }

    private func commitReviewed(_ vault: Vault, message: String?, approval: GitUploadReview?) async throws -> String {
        let author = try await account.restore().gitAuthor
        guard let operations else { throw WorkspaceFileError.externalChange }
        let protected = try await operations.retainPrivateFiles(syncRecord.localOnlyPaths)
        return try await git.commit(at: vault.root, message: message ?? "Update vault from Tolaria mobile",
                                    author: author, protecting: protected, allowing: approval)
    }

    private func synchronizeGit(_ vault: Vault, url: URL, revision: Int, resolution: GitResolution?) async throws {
        state.patch(vault) { $0.phase = .fetch }
        let outcome = try await syncWithAuthRecovery(vault: vault, url: url, resolution: resolution)
        try await reload()
        if case .conflicts(let review) = outcome {
            let comparison = try await git.previews(at: vault.root, review: review)
            versions = comparison
            gitReview = review
            failedSync(vault, kind: .conflict)
        } else {
            clearConflictReview()
            let ignored = try await localFiles(in: vault, verifyingTracked: true)
            completedSync(vault, revision: revision, excluding: ignored)
        }
    }

    private func clearConflictReview() {
        versions = []
        gitReview = nil
    }

    private func syncWithAuthRecovery(
        vault: Vault, url: URL, resolution: GitResolution?
    ) async throws -> GitSync {
        let reachedPush = OSAllocatedUnfairLock(initialState: false)
        let forward = progressHandler()
        let tracked: GitProgressHandler = { update in
            if update.phase == .push { reachedPush.withLock { $0 = true } }
            forward(update)
        }
        do {
            return try await runSyncWithRefresh(
                vault: vault, url: url, resolution: resolution, reachedPush: reachedPush, progress: tracked
            )
        } catch {
            // Once merge has advanced HEAD and push began, any pre-merge conflict review is stale.
            if resolution != nil, reachedPush.withLock({ $0 }) { clearConflictReview() }
            throw error
        }
    }

    private func runSyncWithRefresh(
        vault: Vault, url: URL, resolution: GitResolution?,
        reachedPush: OSAllocatedUnfairLock<Bool>, progress: @escaping GitProgressHandler
    ) async throws -> GitSync {
        let session = try await account.currentSession()
        do {
            return try await git.sync(at: vault.root, remote: url, token: session?.accessToken,
                                      author: session.gitAuthor, resolution: resolution, progress: progress)
        } catch GitFailure.authentication where session?.refreshToken != nil {
            guard let token = session?.accessToken,
                  let renewed = try await account.refreshedSession(replacing: token) else {
                throw GitFailure.authentication
            }
            // If merge already advanced HEAD before push hit 401, retry pushing without re-applying resolution.
            let nextResolution = reachedPush.withLock { $0 } ? nil : resolution
            return try await git.sync(at: vault.root, remote: url, token: renewed.accessToken,
                                      author: renewed.gitAuthor, resolution: nextResolution,
                                      progress: progress)
        }
    }

    func attachmentProtection(for path: String, in vault: Vault) async throws -> VaultUploadProtection? {
        guard gitVault else { return nil }
        guard let operations, active?.id == vault.id else { throw WorkspaceFileError.externalChange }
        try await state.persistHistory()
        let ignored = try await git.ignoredPaths(at: vault.root, among: [path])
        let paths = try await operations.retainPrivateFiles(ignored.union(syncRecord.localOnlyPaths))
        guard paths.contains(where: { $0.lowercased() == path.lowercased() }) else { return nil }
        return try VaultUploadProtection(root: vault.root, home: home)
    }

    func preserveExclusions() async throws {
        guard let vault = active, gitVault else { return }
        guard let operations else { throw WorkspaceFileError.externalChange }
        try await state.persistHistory()
        let paths = try await localFiles(in: vault)
        _ = try await operations.retainPrivateFiles(paths.union(syncRecord.localOnlyPaths))
    }

    private func localFiles(
        in vault: Vault, including pending: [String] = [], verifyingTracked: Bool = false
    ) async throws -> Set<String> {
        // A folder move can leave one pending directory with a mix of tracked and ignored children.
        let paths = pending + assets + library.notes.map(\.path) + syncRecord.pendingPaths.map(\.path)
        return try await git.localFiles(at: vault.root, among: paths, verifyingTracked: verifyingTracked)
    }

    private func reportGitFailure(_ error: Error, vault: Vault, automatic: Bool) {
        let reason = GitIssue(error)
        if reason.kind == .local { state.telemetry.report(.git) }
        if reason.resetReview { clearConflictReview() }
        failedSync(vault, kind: reason.kind)
        if !automatic { failed = reason.key }
    }
}

private struct GitCloneRequest: Sendable {
    private enum RetryOutcome { case completed, fallback(Error?) }

    let remote: URL
    let root: URL
    let client: GitClient
    let connection: GitHubAccount
    let progress: GitProgressHandler

    func run() async throws {
        let (session, sessionError) = try await loadSession()
        do {
            try await client.clone(remote: remote, to: root, token: session?.accessToken, progress: progress)
        } catch GitFailure.authentication {
            guard let failed = session else { throw sessionError ?? GitFailure.authentication }
            try await retry(after: failed)
        }
    }

    private func loadSession() async throws -> (GitHubSession?, Error?) {
        do {
            return (try await connection.currentSession(), nil)
        } catch let error as GitHubError where error == .expired || error == .denied || error == .credentials {
            // An expired or unreadable GitHub session must not prevent cloning a public repository by URL.
            return (nil, error)
        }
    }

    private func retry(after failed: GitHubSession) async throws {
        guard case .fallback(let refreshError) = try await tryRefreshed(after: failed) else { return }
        do {
            try await client.clone(remote: remote, to: root, token: nil, progress: progress)
        } catch GitFailure.authentication { throw refreshError ?? GitFailure.authentication }
    }

    private func tryRefreshed(after failed: GitHubSession) async throws -> RetryOutcome {
        guard failed.refreshToken != nil else { return .fallback(nil) }
        do {
            guard let renewed = try await connection.refreshedSession(replacing: failed.accessToken) else {
                return .fallback(nil)
            }
            return try await attemptAuthorized(token: renewed.accessToken)
        } catch let error as GitHubError where error == .expired || error == .denied || error == .credentials {
            return .fallback(error)
        }
    }

    private func attemptAuthorized(token: String) async throws -> RetryOutcome {
        do {
            try await client.clone(remote: remote, to: root, token: token, progress: progress)
            return .completed
        } catch GitFailure.authentication { return .fallback(nil) }
    }
}

private extension GitHubSession {
    var gitAuthor: GitAuthor {
        let address = "\(userID)+\(login)@users.noreply.github.com"
        return GitAuthor(name: login, email: address)
    }
}

private extension Optional where Wrapped == GitHubSession {
    var gitAuthor: GitAuthor {
        self?.gitAuthor ?? GitAuthor(name: "Tolaria mobile", email: "mobile@tolaria.app")
    }
}

private struct GitIssue {
    var kind = SyncRecord.Failure.local
    var key = "mobile.sync.local"
    var resetReview = false

    init(_ error: Error) {
        if let account = error as? GitHubError {
            key = account.messageKey
            switch account {
            case .network, .timeout: kind = .retry
            default: kind = .authentication
            }
        } else if let failure = error as? GitFailure {
            reflect(failure)
        }
    }

    private mutating func reflect(_ failure: GitFailure) {
        switch failure {
        case .authentication:
            key = "mobile.sync.authentication"
            kind = .authentication
        case .dirty:
            key = "mobile.git.uncommitted"
            resetReview = true
        case .noChanges: key = "git.commitMessage.noChanges"
        case .staleReview, .remoteChanged:
            key = "mobile.sync.stale"
            resetReview = true
        case .operation:
            key = "mobile.vaults.requestFailed"
            kind = .retry
        case .rejected, .unsupportedConflict:
            resetReview = true
        default: break
        }
    }
}
