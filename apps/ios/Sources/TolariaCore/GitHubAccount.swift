import Foundation

/// Serializes secure writes and makes cancellation, sign-out and reconnect
/// invalidate work that might still be waiting on the network.
actor GitHubAccount {
    static let installationSettings = URL(string: "https://github.com/apps/tolaria-md/installations/new")

    private let storage: any GitHubStorage
    private let flow: GitHubDeviceFlow
    private let catalog: GitHubRepositories
    private var session: GitHubSession?
    private var revision = UUID()
    private var attempt = UUID()
    private var pending: UUID?
    private var starting: Task<GitHubDeviceCode, Error>?
    private var signingIn: Task<GitHubSession, Error>?
    private var refreshing: Task<GitHubSession, Error>?
    private var listings = [UUID: Task<[GitHubRepository], Error>]()

    init(
        clientID: String? = nil,
        transport: any GitHubTransport = GitHubHTTP(),
        storage: any GitHubStorage = GitHubKeychain(),
        clock: any GitHubClock = GitHubSystemClock()
    ) {
        self.storage = storage
        let api = GitHubAPI(transport: transport)
        flow = GitHubDeviceFlow(clientID: clientID, api: api, clock: clock)
        catalog = GitHubRepositories(api: api)
    }
}

extension GitHubAccount {
    @discardableResult
    func restore() throws -> GitHubSession? {
        if let session { return session }
        session = try storage.read()
        return session
    }

    func begin() async throws -> GitHubDeviceCode {
        cancelSignIn()
        let id = attempt
        let task = Task { try await flow.begin() }
        starting = task
        defer { if attempt == id { starting = nil } }
        let code = try await Self.cancellable(task)
        guard attempt == id else { throw CancellationError() }
        pending = code.id
        return code
    }

    @discardableResult
    func finish(_ code: GitHubDeviceCode) async throws -> GitHubSession {
        guard pending == code.id else { throw CancellationError() }
        pending = nil
        let id = attempt
        let task = Task { try await flow.finish(code) }
        signingIn = task
        defer { if attempt == id { signingIn = nil } }
        let verified = try await Self.cancellable(task)
        guard attempt == id else { throw CancellationError() }
        try storage.save(verified)
        invalidateRefresh()
        session = verified
        return verified
    }

    func cancelSignIn() {
        attempt = UUID()
        pending = nil
        starting?.cancel()
        starting = nil
        signingIn?.cancel()
        signingIn = nil
    }

    func signOut() throws {
        cancelSignIn()
        invalidateRefresh()
        try storage.clear()
        session = nil
    }

}

extension GitHubAccount {
    func currentSession() async throws -> GitHubSession? {
        try Task.checkCancellation()
        let id = revision
        let now = await flow.clock.now()
        guard revision == id else { throw CancellationError() }
        guard let current = try restore() else { return nil }
        guard current.needsRefresh(at: now) else { return current }
        let refreshed = try await renewal(current, id: id).value
        try Task.checkCancellation()
        guard revision == id else { throw CancellationError() }
        return refreshed
    }

    func refreshedSession(replacing failedToken: String) async throws -> GitHubSession? {
        try Task.checkCancellation()
        let id = revision
        guard let current = try restore() else { return nil }
        guard current.accessToken == failedToken else { return current }
        guard current.refreshToken != nil else { throw GitHubError.expired }
        let refreshed = try await renewal(current, id: id).value
        try Task.checkCancellation()
        guard revision == id else { throw CancellationError() }
        return refreshed
    }

    func repositories(page: Int? = nil) async throws -> [GitHubRepository] {
        let id = revision
        guard let active = try await currentSession() else { throw GitHubError.expired }
        guard revision == id else { throw CancellationError() }
        do {
            return try await fetchRepositories(for: active, page: page, revision: id)
        } catch GitHubError.expired where active.refreshToken != nil {
            return try await retryRepositoriesAfterExpiry(replacing: active.accessToken, page: page, revision: id)
        }
    }

    private func retryRepositoriesAfterExpiry(
        replacing failedToken: String, page: Int?, revision id: UUID
    ) async throws -> [GitHubRepository] {
        guard revision == id else { throw CancellationError() }
        guard let renewed = try await refreshedSession(replacing: failedToken) else {
            throw GitHubError.expired
        }
        guard revision == id else { throw CancellationError() }
        return try await fetchRepositories(for: renewed, page: page, revision: id)
    }

    private func fetchRepositories(
        for active: GitHubSession, page: Int?, revision id: UUID
    ) async throws -> [GitHubRepository] {
        let requestID = UUID()
        let task = Task { try await catalog.list(for: active, page: page) }
        listings[requestID] = task
        defer { listings[requestID] = nil }
        let items = try await Self.cancellable(task)
        guard revision == id else { throw CancellationError() }
        return items
    }

    private func persistSession(_ updated: GitHubSession, ifRevision id: UUID) throws {
        guard revision == id else { throw CancellationError() }
        try storage.save(updated)
        session = updated
    }

    private func renewal(_ current: GitHubSession, id: UUID) -> Task<GitHubSession, Error> {
        if let refreshing { return refreshing }
        let task = Task {
            defer { if revision == id { refreshing = nil } }
            let verified = try await flow.refresh(current) { rotated in
                try await self.persistSession(rotated, ifRevision: id)
            }
            try persistSession(verified, ifRevision: id)
            return verified
        }
        refreshing = task
        return task
    }

    private func invalidateRefresh() {
        revision = UUID()
        refreshing?.cancel()
        refreshing = nil
        for task in listings.values { task.cancel() }
        listings.removeAll()
    }

    private static func cancellable<Value: Sendable>(_ task: Task<Value, Error>) async throws -> Value {
        try await withTaskCancellationHandler {
            let result = try await task.value
            try Task.checkCancellation()
            return result
        } onCancel: {
            task.cancel()
        }
    }
}
