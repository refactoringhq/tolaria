import CLibgit2

/// Use the refs reported by this fetch. A stale local tracking ref can outlive a removed remote branch.
enum GitAdvertisement {
    static func tip(_ remote: OpaquePointer, branch: String) throws -> git_oid? {
        var entries: UnsafeMutablePointer<UnsafePointer<git_remote_head>?>?
        var count = 0
        try checkGit(git_remote_ls(&entries, &count, remote))
        guard count > 0 else { return nil }
        guard let entries else { throw GitFailure.remoteChanged }
        for item in UnsafeBufferPointer(start: entries, count: count) {
            guard let item, let name = item.pointee.name else { throw GitFailure.remoteChanged }
            if String(cString: name) == "refs/heads/\(branch)" { return item.pointee.oid }
        }
        throw GitFailure.remoteChanged
    }
}

struct GitPushBoundary {
    let source: String?
    let destination: String

    func accepts(_ update: git_push_update) -> Bool {
        guard gitID(update.dst) == destination else { return false }
        if let source { return gitID(update.src) == source }
        var previous = update.src
        return git_oid_is_zero(&previous) == 1
    }
}
