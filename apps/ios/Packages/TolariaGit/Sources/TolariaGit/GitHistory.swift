import CLibgit2
import Foundation

struct GitHistory {
    let branch: String
    let local: git_oid
    let incoming: git_oid

    func review(paths: [String]) -> GitReview {
        GitReview(paths: paths, local: gitID(local), remote: gitID(incoming))
    }

    func compare(_ repo: OpaquePointer) throws -> (ahead: Int, behind: Int) {
        var ahead = 0
        var behind = 0
        var left = local
        var right = incoming
        try checkGit(git_graph_ahead_behind(&ahead, &behind, repo, &left, &right))
        return (ahead, behind)
    }
}

extension GitRepository {
    func sync(using transport: GitTransport, author: GitAuthor, resolution: GitResolution?) throws -> GitSync {
        try ensureClean()
        let branch = try currentBranch()
        let initial = try optionalReference("HEAD")
        var expected = initial
        for attempt in 1...3 {
            do {
                let result = try integrate(transport, branch: branch, initial: expected, author: author,
                                           resolution: attempt == 1 ? resolution : nil)
                // Edits can arrive during transfer, and checkout can expose newly unignored files.
                try ensureClean()
                guard initial.map(gitID) != expected.map(gitID) else { return result }
                return result == .pushed || result == .unchanged ? .updated : result
            } catch let race as GitPushRace {
                try ensureClean()
                try verifyHead(race.tip, branch: branch)
                expected = race.tip
            }
        }
        throw GitFailure.remoteChanged
    }

    private func integrate(_ transport: GitTransport, branch: String, initial: git_oid?,
                           author: GitAuthor, resolution: GitResolution?) throws -> GitSync {
        guard let remote = try fetchedTip(transport, branch: branch) else {
            return try firstSync(transport, branch: branch, initial: initial, resolution: resolution)
        }
        guard let initial else { throw GitFailure.remoteChanged }
        try verifyHead(initial, branch: branch)
        let history = GitHistory(branch: branch, local: initial, incoming: remote)
        try requireMergeHistory(history, using: transport)
        let distance = try history.compare(raw)
        if distance.ahead > 0, distance.behind > 0 {
            return try merge(history, transport: transport, author: author, resolution: resolution)
        }
        guard resolution == nil else { throw GitFailure.staleReview }
        if distance.behind > 0 {
            try advance(history, to: remote)
            return .updated
        }
        guard distance.ahead > 0 else { return .unchanged }
        try transport.push(raw, branch: branch, from: remote, to: initial)
        return .pushed
    }

    private func fetchedTip(_ transport: GitTransport, branch: String) throws -> git_oid? {
        let advertised = try transport.fetch(raw, branch: branch)
        try ensureClean()
        let tracking = try optionalReference("refs/remotes/origin/\(branch)")
        guard tracking.map(gitID) == advertised.map(gitID) else { throw GitFailure.remoteChanged }
        return advertised
    }

    private func firstSync(_ transport: GitTransport, branch: String,
                           initial: git_oid?, resolution: GitResolution?) throws -> GitSync {
        guard resolution == nil else { throw GitFailure.staleReview }
        guard let initial else { return .unchanged }
        try verifyHead(initial, branch: branch)
        try transport.push(raw, branch: branch, from: nil, to: initial)
        return .pushed
    }

    func currentBranch() throws -> String {
        var head: OpaquePointer?
        try checkGit(git_reference_lookup(&head, raw, "HEAD"))
        defer { git_reference_free(head) }
        guard let full = git_reference_symbolic_target(head), String(cString: full).hasPrefix("refs/heads/") else {
            throw GitFailure.unsafeRepository
        }
        return String(String(cString: full).dropFirst("refs/heads/".count))
    }

    func verifyHead(_ expected: git_oid, branch: String) throws {
        guard try currentBranch() == branch, try gitID(reference("HEAD")) == gitID(expected) else {
            throw GitFailure.dirty
        }
    }

    private func optionalReference(_ name: String) throws -> git_oid? {
        var result = git_oid()
        let code = git_reference_name_to_id(&result, raw, name)
        if code == GIT_ENOTFOUND.rawValue || code == GIT_EUNBORNBRANCH.rawValue { return nil }
        try checkGit(code)
        return result
    }

    func reference(_ name: String) throws -> git_oid {
        var result = git_oid()
        try checkGit(git_reference_name_to_id(&result, raw, name))
        return result
    }
}
