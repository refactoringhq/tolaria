import CLibgit2
import Foundation

/// A snapshot of this branch's most recent first-parent commits. Never a remote sync status.
public struct GitPulse: Sendable {
    public struct Commit: Identifiable, Sendable {
        public let id: String
        public let subject: String
        public let date: Date
        public let shallow: Bool
        let branch: String
        let head: String
        let parent: String?
    }

    public let branch: String
    public let commits: [Commit]
}

extension GitClient {
    public func pulse(at root: URL) throws -> GitPulse {
        try perform {
            let repository = try GitRepository(root: root, readOnly: true)
            let branch = try repository.currentBranch()
            let unborn = git_repository_head_unborn(repository.raw)
            if unborn == 1 { return GitPulse(branch: branch, commits: []) }
            try checkGit(unborn)
            return try repository.recentCommits(branch: branch)
        }
    }

    func inspect<T>(at root: URL, commit: GitPulse.Commit,
                    using read: (GitRepository) throws -> T) throws -> T {
        try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            guard !commit.shallow else { throw GitFailure.staleReview }
            try repo.requireSnapshot(commit)
            let result = try read(repo)
            try Task.checkCancellation()
            try repo.requireSnapshot(commit)
            return result
        }
    }
}

extension GitRepository {
    func pulseID(_ string: String) throws -> git_oid {
        var id = git_oid()
        try checkGit(git_oid_from_string(&id, string, git_repository_oid_type(raw)))
        guard gitID(id) == string else { throw GitFailure.unsafeRepository }
        return id
    }

    fileprivate func requireSnapshot(_ commit: GitPulse.Commit) throws {
        guard try currentBranch() == commit.branch, try gitID(reference("HEAD")) == commit.head else {
            throw GitFailure.staleReview
        }
    }

    fileprivate func recentCommits(branch: String) throws -> GitPulse {
        let head = try reference("HEAD")
        let shallow = try shallowCommits()
        var next: String? = gitID(head)
        var entries: [GitPulse.Commit] = []
        while let id = next, entries.count < 25 {
            try Task.checkCancellation()
            let entry = try pulseCommit(id, branch: branch, head: gitID(head), shallow: shallow.contains(id))
            entries.append(entry)
            next = entry.parent
        }
        try verifyHead(head, branch: branch)
        return GitPulse(branch: branch, commits: entries)
    }

    private func pulseCommit(_ id: String, branch: String, head: String, shallow: Bool) throws -> GitPulse.Commit {
        var oid = try pulseID(id)
        var commit: OpaquePointer?
        try checkGit(git_commit_lookup(&commit, raw, &oid))
        defer { git_commit_free(commit) }
        let subject = git_commit_summary(commit).flatMap { String(validatingUTF8: $0) } ?? ""
        let date = Date(timeIntervalSince1970: TimeInterval(git_commit_time(commit)))
        let parent = shallow ? nil : git_commit_parent_id(commit, 0).map { gitID($0.pointee) }
        return GitPulse.Commit(id: id, subject: String(subject.prefix(240)), date: date,
                               shallow: shallow, branch: branch, head: head, parent: parent)
    }

    /// libgit2 may hide the parent of a shallow commit, just like a genuine root.
    private func shallowCommits() throws -> Set<String> {
        let file = root.appending(path: ".git/shallow")
        guard try GitPaths.itemKind(file) == .typeRegular else { return [] }
        let lines = try String(contentsOf: file, encoding: .utf8).split(separator: "\n")
        return Set(try lines.map { try gitID(pulseID(String($0))) })
    }
}
