import CLibgit2
import Foundation

extension GitHistory {
    func hasUniqueBase(in repo: OpaquePointer) throws -> Bool {
        if gitID(local) == gitID(incoming) { return true }
        var bases = git_oidarray()
        defer { git_oidarray_dispose(&bases) }
        var left = local
        var right = incoming
        let status = git_merge_bases(&bases, repo, &left, &right)
        if status == GIT_ENOTFOUND.rawValue { return false }
        try checkGit(status)
        guard bases.count == 1 else { throw GitFailure.unsupportedConflict }
        return true
    }

    /// The shallow file may include boundaries for old branches. Never ask for arbitrary object IDs.
    func reachableBoundary(in repository: GitRepository, excluding visited: Set<String>) throws -> String {
        let path = repository.root.appending(path: ".git/shallow")
        guard try GitPaths.itemKind(path) == .typeRegular else { throw GitFailure.unsupportedConflict }
        let contents = try String(contentsOf: path, encoding: .utf8)
        for line in contents.split(separator: "\n") {
            let name = String(line)
            if visited.contains(name) { continue }
            if try reachable(name, in: repository.raw) { return name }
        }
        throw GitFailure.unsupportedConflict
    }

    private func reachable(_ name: String, in repo: OpaquePointer) throws -> Bool {
        var boundary = git_oid()
        let type = git_repository_oid_type(repo)
        guard git_oid_from_string(&boundary, name, type) == 0,
              gitID(boundary) == name else { throw GitFailure.unsafeRepository }
        let tips = [local, incoming]
        let result = git_graph_reachable_from_any(repo, &boundary, tips, tips.count)
        guard result >= 0 else { throw GitFailure.unsafeRepository }
        return result == 1
    }
}

extension GitRepository {
    func requireMergeHistory(_ history: GitHistory, using transport: GitTransport) throws {
        var visited = Set<String>()
        while try !history.hasUniqueBase(in: raw) {
            // Each request can add at most 16 generations. Bound network work even on hostile histories.
            guard visited.count < 64 else { throw GitFailure.unsupportedConflict }
            let boundary = try history.reachableBoundary(in: self, excluding: visited)
            visited.insert(boundary)
            try transport.deepen(raw, boundary: boundary, history: history)
            try ensureClean()
            try verifyHead(history.local, branch: history.branch)
            let tracking = try reference("refs/remotes/origin/\(history.branch)")
            guard gitID(tracking) == gitID(history.incoming) else { throw GitFailure.remoteChanged }
        }
    }
}
