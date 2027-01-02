import CLibgit2
import Foundation

public enum GitPreview: Equatable, Sendable {
    case deleted
    case binary
    case text(String, truncated: Bool)
}

public struct GitConflictPreview: Identifiable, Equatable, Sendable {
    public var id: String { path }
    public let path: String
    public let local: GitPreview
    public let remote: GitPreview
}

extension GitClient {
    /// Check only the directory and intent file on the normal startup path.
    public func recover(at root: URL) throws {
        guard root.isFileURL, try GitPaths.itemKind(root) == .typeDirectory else {
            throw GitFailure.unsafeRepository
        }
        let metadata = root.appending(path: ".git")
        guard try GitPaths.itemKind(metadata) == .typeDirectory else { throw GitFailure.unsafeRepository }
        let journal = metadata.appending(path: "tolaria-checkout.json")
        guard try GitPaths.itemKind(journal) != nil || GitSelectedLease.pending(at: root) else { return }
        try perform { _ = try GitRepository(root: root) }
    }

    /// Reads only the two immutable commits from the locally captured review.
    public func previews(at root: URL, review: GitReview) throws -> [GitConflictPreview] {
        try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            let tips = try repo.previewTips(review)
            let local = try repo.versions(in: tips.local, paths: review.paths)
            let incoming = try repo.versions(in: tips.incoming, paths: review.paths)
            _ = try repo.previewTips(review)
            return review.paths.indices.map { offset in
                GitConflictPreview(path: review.paths[offset], local: local[offset], remote: incoming[offset])
            }
        }
    }
}

private extension GitRepository {
    func previewTips(_ review: GitReview) throws -> GitHistory {
        let branch = try currentBranch()
        let local = try reference("HEAD")
        let incoming = try reference("refs/remotes/origin/\(branch)")
        guard gitID(local) == review.local, gitID(incoming) == review.remote,
              try !isDirty() else { throw GitFailure.staleReview }
        return GitHistory(branch: branch, local: local, incoming: incoming)
    }

    func versions(in id: git_oid, paths: [String]) throws -> [GitPreview] {
        var id = id
        var commit: OpaquePointer?
        try checkGit(git_commit_lookup(&commit, raw, &id))
        defer { git_commit_free(commit) }
        var tree: OpaquePointer?
        try checkGit(git_commit_tree(&tree, commit))
        defer { git_tree_free(tree) }
        return try paths.map { path in
            try Task.checkCancellation()
            try GitPaths.validateName(path)
            return try version(in: tree, path: path)
        }
    }

    func version(in tree: OpaquePointer?, path: String) throws -> GitPreview {
        var entry: OpaquePointer?
        let status = git_tree_entry_bypath(&entry, tree, path)
        if status == GIT_ENOTFOUND.rawValue { return .deleted }
        try checkGit(status)
        defer { git_tree_entry_free(entry) }
        guard git_tree_entry_type(entry) == GIT_OBJECT_BLOB, let id = git_tree_entry_id(entry) else {
            throw GitFailure.unsupportedConflict
        }
        return try blobPreview(id)
    }

    func blobPreview(_ id: UnsafePointer<git_oid>) throws -> GitPreview {
        var blob: OpaquePointer?
        try checkGit(git_blob_lookup(&blob, raw, id))
        defer { git_blob_free(blob) }
        guard git_blob_is_binary(blob) == 0 else { return .binary }
        let size = git_blob_rawsize(blob)
        guard size > 0 else { return .text("", truncated: false) }
        guard let bytes = git_blob_rawcontent(blob) else { throw GitFailure.unsafeRepository }
        let limit = 32_000
        let truncated = size > limit
        var count = Int(min(size, UInt64(limit)))
        if truncated {
            while count > 0, bytes.load(fromByteOffset: count, as: UInt8.self) & 0xC0 == 0x80 {
                count -= 1
            }
        }
        let data = Data(bytes: bytes, count: count)
        guard let text = String(data: data, encoding: .utf8) else { return .binary }
        return .text(text, truncated: truncated)
    }
}
