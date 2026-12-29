import CLibgit2

/// Resolve HEAD before git_clone builds its fetchspec. A wildcard would request every branch tip.
struct GitCloneSource {
    let fetchspec: String

    init(address: String, connection: inout git_remote_connect_options) throws {
        var creation = git_remote_create_options()
        try checkGit(git_remote_create_options_init(&creation, UInt32(GIT_REMOTE_CREATE_OPTIONS_VERSION)))
        creation.flags = GIT_REMOTE_CREATE_SKIP_INSTEADOF.rawValue
        var probe: OpaquePointer?
        try checkGit(git_remote_create_with_opts(&probe, address, &creation))
        defer { git_remote_free(probe) }
        guard let probe else { throw GitFailure.invalidRemote }
        try checkGit(git_remote_connect_ext(probe, GIT_DIRECTION_FETCH, &connection))
        defer { git_remote_disconnect(probe) }
        try Task.checkCancellation()
        fetchspec = try Self.spec(probe)
    }

    private static func spec(_ remote: OpaquePointer) throws -> String {
        var refs: UnsafeMutablePointer<UnsafePointer<git_remote_head>?>?
        var count = 0
        try checkGit(git_remote_ls(&refs, &count, remote))
        guard count > 0 else { return "" }
        guard let refs, let head = refs.pointee?.pointee,
              let name = head.name, String(cString: name) == "HEAD" else { throw GitFailure.remoteChanged }
        let entries = UnsafeBufferPointer(start: refs, count: count)
        let target = try defaultRef(head, entries: entries)
        return try trackingSpec(target, head: head, remote: remote)
    }

    private static func trackingSpec(_ target: String, head: git_remote_head, remote: OpaquePointer) throws -> String {
        var valid: Int32 = 0
        try checkGit(git_reference_name_is_valid(&valid, target))
        guard valid == 1, target.hasPrefix("refs/heads/") else { throw GitFailure.remoteChanged }
        let branch = target.dropFirst("refs/heads/".count)
        guard try GitAdvertisement.tip(remote, branch: String(branch)).map(gitID) == gitID(head.oid) else {
            throw GitFailure.remoteChanged
        }
        return "+\(target):refs/remotes/origin/\(branch)"
    }

    private static func defaultRef(
        _ head: git_remote_head, entries: UnsafeBufferPointer<UnsafePointer<git_remote_head>?>
    ) throws -> String {
        if let target = head.symref_target { return String(cString: target) }
        // Older servers omit symref. Refuse an ambiguous guess between matching branches.
        let candidates = entries.compactMap { item -> String? in
            guard let item, let name = item.pointee.name, gitID(item.pointee.oid) == gitID(head.oid) else { return nil }
            let ref = String(cString: name)
            return ref.hasPrefix("refs/heads/") ? ref : nil
        }
        guard candidates.count == 1, let ref = candidates.first else { throw GitFailure.remoteChanged }
        return ref
    }

    func clone(to path: String, address: String, fetch: git_fetch_options) throws -> Int32 {
        var options = git_clone_options()
        try checkGit(git_clone_options_init(&options, UInt32(GIT_CLONE_OPTIONS_VERSION)))
        options.fetch_opts = fetch
        options.remote_cb = { output, repo, name, url, payload in
            var creation = git_remote_create_options()
            let status = git_remote_create_options_init(&creation, UInt32(GIT_REMOTE_CREATE_OPTIONS_VERSION))
            guard status == 0 else { return status }
            creation.repository = repo
            creation.name = name
            creation.flags = GIT_REMOTE_CREATE_SKIP_INSTEADOF.rawValue
            creation.flags |= GIT_REMOTE_CREATE_SKIP_DEFAULT_FETCHSPEC.rawValue
            if let payload { creation.fetchspec = UnsafeRawPointer(payload).assumingMemoryBound(to: CChar.self) }
            return git_remote_create_with_opts(output, url, &creation)
        }
        var repo: OpaquePointer?
        defer { git_repository_free(repo) }
        let status = fetchspec.withCString { spec in
            options.payload = fetchspec.isEmpty ? nil : UnsafeMutableRawPointer(mutating: spec)
            return git_clone(&repo, address, path, &options)
        }
        guard status == 0 else { return status }
        guard let repo else { throw GitFailure.unsafeRepository }
        _ = try GitTree(repository: repo)
        return status
    }
}
