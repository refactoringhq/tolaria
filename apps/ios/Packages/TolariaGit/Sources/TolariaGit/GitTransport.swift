import CLibgit2
import Foundation

/// One operation owns its credential callback context. No credential enters the URL or repository config.
final class GitTransport {
    private let address: String
    private let token: String?
    private var supplied = false
    private var rejected = false
    private var boundary: GitPushBoundary?

    private var progress: GitProgressReporter

    init(remote: URL, token: String?, progress: GitProgressHandler? = nil) {
        self.progress = GitProgressReporter(progress)
        address = remote.absoluteString
        self.token = token
    }

    func clone(into staging: URL) throws {
        try progress.begin(.clone)
        var options = git_clone_options()
        try checkGit(git_clone_options_init(&options, UInt32(GIT_CLONE_OPTIONS_VERSION)))
        options.fetch_opts = try fetchOptions()
        options.remote_cb = { output, repo, name, url, _ in
            var creation = git_remote_create_options()
            let status = git_remote_create_options_init(&creation, UInt32(GIT_REMOTE_CREATE_OPTIONS_VERSION))
            guard status == 0 else { return status }
            creation.repository = repo
            creation.name = name
            creation.flags = GIT_REMOTE_CREATE_SKIP_INSTEADOF.rawValue
            return git_remote_create_with_opts(output, url, &creation)
        }
        var repo: OpaquePointer?
        defer { git_repository_free(repo) }
        let status = git_clone(&repo, address, staging.path, &options)
        try complete(status)
        guard let repo else { throw GitFailure.unsafeRepository }
        _ = try GitTree(repository: repo)
    }

    func fetch(_ repo: OpaquePointer, branch: String) throws -> git_oid? {
        try progress.begin(.fetch)
        let remote = try validatedRemote(repo)
        defer { git_remote_free(remote) }
        var options = try fetchOptions()
        if git_repository_is_shallow(repo) != 0 {
            options.depth = Int32(GIT_FETCH_DEPTH_UNSHALLOW.rawValue)
        }
        try transfer("refs/heads/\(branch):refs/remotes/origin/\(branch)") {
            git_remote_fetch(remote, $0, &options, nil)
        }
        return try GitAdvertisement.tip(remote, branch: branch)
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
        try transfer("\(ref):\(ref)") { git_remote_push(remote, $0, &options) }
        guard !rejected else { throw GitFailure.rejected }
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
        rejected = false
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
            if status != nil { Unmanaged<GitTransport>.fromOpaque(raw).takeUnretainedValue().rejected = true }
            return 0
        }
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
