import CLibgit2
import Foundation

/// Only push negotiation can request another fetch. Never retry a failed branch or review check.
struct GitPushRace: Error {
    let tip: git_oid
}

/// One operation owns its credential callback context. No credential enters the URL or repository config.
final class GitTransport {
    private let address: String
    private let token: String?
    private var supplied = false
    private var rejection: GitFailure?
    private var boundary: GitPushBoundary?

    private var progress: GitProgressReporter

    init(remote: URL, token: String?, progress: GitProgressHandler? = nil) {
        self.progress = GitProgressReporter(progress)
        address = remote.absoluteString
        self.token = token
    }

    func clone(into staging: URL) throws {
        try progress.begin(.clone)
        var connection = git_remote_connect_options()
        try checkGit(git_remote_connect_options_init(&connection, UInt32(GIT_REMOTE_CONNECT_OPTIONS_VERSION)))
        connection.follow_redirects = GIT_REMOTE_REDIRECT_NONE
        register(&connection.callbacks)
        let source = try GitCloneSource(address: address, connection: &connection)
        var options = try fetchOptions()
        // libgit2's file transport rejects any nonzero depth. Only disposable file fixtures use it.
        options.depth = address.hasPrefix("file:") ? 0 : 1
        try complete(source.clone(to: staging.path, address: address, fetch: options))
    }

    func fetch(_ repo: OpaquePointer, branch: String) throws -> git_oid? {
        try progress.begin(.fetch)
        let remote = try validatedRemote(repo)
        defer { git_remote_free(remote) }
        if address.hasPrefix("file:"), git_repository_is_shallow(repo) != 0 {
            return try shallowFileTip(repo, remote: remote, branch: branch)
        }
        var options = try fetchOptions()
        try transfer("+refs/heads/\(branch):refs/remotes/origin/\(branch)") {
            git_remote_fetch(remote, $0, &options, nil)
        }
        return try GitAdvertisement.tip(remote, branch: branch)
    }

    /// libgit2's local backend returns an empty shallow list after downloading a pack.
    /// Never lose an existing boundary just to sync a fixture.
    private func shallowFileTip(_ repo: OpaquePointer, remote: OpaquePointer, branch: String) throws -> git_oid? {
        var connection = git_remote_connect_options()
        try checkGit(git_remote_connect_options_init(&connection, UInt32(GIT_REMOTE_CONNECT_OPTIONS_VERSION)))
        try checkGit(git_remote_connect_ext(remote, GIT_DIRECTION_FETCH, &connection))
        defer { git_remote_disconnect(remote) }
        let advertised = try GitAdvertisement.tip(remote, branch: branch)
        var known = git_oid()
        try checkGit(git_reference_name_to_id(&known, repo, "refs/remotes/origin/\(branch)"))
        guard advertised.map(gitID) == gitID(known) else { throw GitFailure.unsupportedConflict }
        return advertised
    }

    func deepen(_ repo: OpaquePointer, boundary: String, history: GitHistory) throws {
        guard !address.hasPrefix("file:") else { throw GitFailure.unsupportedConflict }
        try progress.begin(.fetch)
        let remote = try validatedRemote(repo)
        defer { git_remote_free(remote) }
        var options = try fetchOptions()
        options.depth = 17 // Absolute depth from this boundary, including the boundary itself.
        options.update_fetchhead = 0
        try transfer(boundary) { git_remote_fetch(remote, $0, &options, nil) }
        let advertised = try GitAdvertisement.tip(remote, branch: history.branch)
        guard advertised.map(gitID) == gitID(history.incoming) else { throw GitFailure.remoteChanged }
    }

    func push(_ repo: OpaquePointer, branch: String, from old: git_oid?, to new: git_oid) throws {
        try progress.begin(.push)
        boundary = GitPushBoundary(source: old.map(gitID), destination: gitID(new))
        let remote = try validatedRemote(repo)
        defer { git_remote_free(remote) }
        var options = git_push_options()
        try checkGit(git_push_options_init(&options, UInt32(GIT_PUSH_OPTIONS_VERSION)))
        options.follow_redirects = GIT_REMOTE_REDIRECT_NONE
        register(&options.callbacks)
        let ref = "refs/heads/\(branch)"
        do {
            try transfer("\(ref):\(ref)") { git_remote_push(remote, $0, &options) }
            if let rejection { throw rejection }
            try updateTrackingBranch(repo, branch: branch, to: new)
        } catch GitFailure.remoteChanged {
            throw GitPushRace(tip: new)
        }
    }

    private func updateTrackingBranch(_ repo: OpaquePointer, branch: String, to target: git_oid) throws {
        var reference: OpaquePointer?
        var oid = target
        let status = git_reference_create(&reference, repo, "refs/remotes/origin/\(branch)", &oid, 1, nil)
        if let reference { git_reference_free(reference) }
        try checkGit(status)
    }

    private func validatedRemote(_ repo: OpaquePointer) throws -> OpaquePointer {
        var configured: OpaquePointer?
        try checkGit(git_remote_lookup(&configured, repo, "origin"))
        defer { git_remote_free(configured) }
        guard let url = git_remote_url(configured), matches(url) else { throw GitFailure.invalidRemote }
        if let push = git_remote_pushurl(configured), !matches(push) { throw GitFailure.invalidRemote }
        var options = git_remote_create_options()
        try checkGit(git_remote_create_options_init(&options, UInt32(GIT_REMOTE_CREATE_OPTIONS_VERSION)))
        options.repository = repo
        options.flags = GIT_REMOTE_CREATE_SKIP_INSTEADOF.rawValue
        var remote: OpaquePointer?
        try checkGit(git_remote_create_with_opts(&remote, address, &options))
        guard let remote else { throw GitFailure.invalidRemote }
        return remote
    }

    private func matches(_ pointer: UnsafePointer<CChar>) -> Bool {
        let raw = String(cString: pointer)
        if raw == address { return true }
        guard let url = URL(string: raw) else { return false }
        let canonical = try? GitClient.canonicalRemote(url)
        return canonical?.absoluteString == address
    }

    private func transfer(_ spec: String, run: (UnsafePointer<git_strarray>) -> Int32) throws {
        try Task.checkCancellation()
        var ref = strdup(spec)
        guard ref != nil else { throw GitFailure.invalidRemote }
        defer { free(ref) }
        try withUnsafeMutablePointer(to: &ref) { buffer in
            var refs = git_strarray(strings: buffer, count: 1)
            try complete(run(&refs))
        }
    }

    private func fetchOptions() throws -> git_fetch_options {
        var options = git_fetch_options()
        try checkGit(git_fetch_options_init(&options, UInt32(GIT_FETCH_OPTIONS_VERSION)))
        options.follow_redirects = GIT_REMOTE_REDIRECT_NONE
        options.download_tags = GIT_REMOTE_DOWNLOAD_TAGS_NONE
        register(&options.callbacks)
        return options
    }

    private func register(_ callbacks: inout git_remote_callbacks) {
        supplied = false
        rejection = nil
        callbacks.payload = Unmanaged.passUnretained(self).toOpaque()
        callbacks.credentials = { credential, url, _, allowed, raw in
            guard let raw, let url else { return GIT_EAUTH.rawValue }
            let context = Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue()
            guard let secret = context.credential(for: String(cString: url), allowed: allowed) else {
                return GIT_EAUTH.rawValue
            }
            return git_credential_userpass_plaintext_new(credential, "x-access-token", secret)
        }
        registerPush(&callbacks)
        registerProgress(&callbacks)
    }

    private func registerPush(_ callbacks: inout git_remote_callbacks) {
        callbacks.push_negotiation = { entries, count, raw in
            guard let raw, count == 1, let update = entries?.pointee else { return GIT_ENONFASTFORWARD.rawValue }
            let context = Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue()
            guard context.boundary?.accepts(update.pointee) == true else { return GIT_ENONFASTFORWARD.rawValue }
            return 0
        }
        callbacks.push_update_reference = { _, status, raw in
            guard let raw else { return GIT_EUSER.rawValue }
            if let status {
                let context = Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue()
                context.rejection = GitTransport.isPushRaceStatus(String(cString: status)) ? .remoteChanged : .rejected
            }
            return 0
        }
    }

    static func isPushRaceStatus(_ raw: String) -> Bool {
        let message = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let exact = ["non-fast-forward", "not-fast-forward", "stale info", "fetch first"]
        if exact.contains(message) { return true }
        guard message.hasPrefix("cannot lock ref ") else { return false }
        if message.contains("reference already exists") { return true }
        if message.contains("reference is missing but expected ") { return true }
        return message.contains(" is at ") && message.contains(" but expected ")
    }

    private func registerProgress(_ callbacks: inout git_remote_callbacks) {
        callbacks.transfer_progress = { stats, raw in
            guard let stats, let raw else { return GIT_EUSER.rawValue }
            let context = Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue()
            let counts = stats.pointee
            return context.progress.report(completed: counts.received_objects, total: counts.total_objects)
        }
        callbacks.push_transfer_progress = { done, total, _, raw in
            guard let raw else { return GIT_EUSER.rawValue }
            let context = Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue()
            return context.progress.report(completed: done, total: total)
        }
    }

    func credential(for url: String, allowed: UInt32) -> String? {
        guard url == address, !supplied, allowed & GIT_CREDENTIAL_USERPASS_PLAINTEXT.rawValue != 0,
              let token, !token.isEmpty, !token.utf8.contains(0) else { return nil }
        supplied = true
        return token
    }

    private func complete(_ status: Int32) throws {
        try Task.checkCancellation()
        try checkGit(status)
    }
}
