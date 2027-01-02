import CLibgit2
import Foundation

extension GitPulse {
    public struct Changes: Sendable {
        public let files: [File]
        public let truncated: Bool
    }

    public struct File: Identifiable, Sendable {
        // Git distinguishes byte spellings that Swift String considers canonically equivalent.
        public var id: Data { Data(path.utf8) }
        public let path: String
        public let kind: Kind
        let commit: Commit
        let before: String?
        let after: String?
    }
}

extension GitPulse.File {
    public enum Kind: Sendable { case added, modified, deleted }
}

extension GitClient {
    public func pulseChanges(at root: URL, commit: GitPulse.Commit) throws -> GitPulse.Changes {
        try inspect(at: root, commit: commit) { try $0.changes(in: commit) }
    }
}

private extension GitRepository {
    /// Compare immutable trees only. No status, index, working directory or remote reads.
    func changes(in commit: GitPulse.Commit) throws -> GitPulse.Changes {
        let current = try tree(commit.id)
        defer { git_tree_free(current) }
        let previous = try commit.parent.map(tree)
        defer { git_tree_free(previous) }
        var diff: OpaquePointer?
        var options = git_diff_options()
        try checkGit(git_diff_options_init(&options, UInt32(GIT_DIFF_OPTIONS_VERSION)))
        options.flags = GIT_DIFF_SKIP_BINARY_CHECK.rawValue
        options.update_index = GIT_INDEX_UPDATE_NONE
        try checkGit(git_diff_tree_to_tree(&diff, raw, previous, current, &options))
        defer { git_diff_free(diff) }
        let total = git_diff_num_deltas(diff)
        let files = try (0..<min(100, total)).map { position in
            try Task.checkCancellation()
            guard let delta = git_diff_get_delta(diff, position) else { throw GitFailure.unsafeRepository }
            return try GitPulse.File(delta.pointee, commit: commit)
        }
        return GitPulse.Changes(files: files, truncated: files.count < total)
    }

    func tree(_ id: String) throws -> OpaquePointer {
        var oid = try pulseID(id)
        var commit: OpaquePointer?
        try checkGit(git_commit_lookup(&commit, raw, &oid))
        defer { git_commit_free(commit) }
        var tree: OpaquePointer?
        try checkGit(git_commit_tree(&tree, commit))
        guard let tree else { throw GitFailure.unsafeRepository }
        return tree
    }
}

private extension GitPulse.File {
    init(_ delta: git_diff_delta, commit: GitPulse.Commit) throws {
        let kind: Kind
        switch delta.status {
        case GIT_DELTA_ADDED: kind = .added
        case GIT_DELTA_DELETED: kind = .deleted
        case GIT_DELTA_MODIFIED: kind = .modified
        default: throw GitFailure.unsafeRepository
        }
        let entry = kind == .deleted ? delta.old_file : delta.new_file
        guard let raw = entry.path, let name = String(validatingUTF8: raw) else { throw GitFailure.unsafeRepository }
        try GitPaths.validateName(name)
        let before = kind == .added ? nil : try Self.blob(delta.old_file)
        let after = kind == .deleted ? nil : try Self.blob(delta.new_file)
        self.init(path: name, kind: kind, commit: commit, before: before, after: after)
    }

    static func blob(_ file: git_diff_file) throws -> String {
        let mode = UInt32(file.mode)
        guard mode == GIT_FILEMODE_BLOB.rawValue || mode == GIT_FILEMODE_BLOB_EXECUTABLE.rawValue else {
            throw GitFailure.unsafeRepository
        }
        return gitID(file.id)
    }
}
