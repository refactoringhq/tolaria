import CLibgit2
import Foundation

extension GitPulse {
    public struct Preview: Sendable {
        /// Missing content is .deleted. A nil preview exceeds the local preview budget.
        public let before: GitPreview?
        public let after: GitPreview?
    }
}

extension GitClient {
    public func pulsePreview(at root: URL, file: GitPulse.File) throws -> GitPulse.Preview {
        try inspect(at: root, commit: file.commit) { repo in
            try GitPulse.Preview(before: repo.preview(file.before), after: repo.preview(file.after))
        }
    }
}

private extension GitRepository {
    /// Look up the committed object by ID, never by opening a path from history.
    func preview(_ identifier: String?) throws -> GitPreview? {
        guard let identifier else { return .deleted }
        var id = try pulseID(identifier)
        guard try fitsPreview(&id) else { return nil }
        var blob: OpaquePointer?
        try checkGit(git_blob_lookup(&blob, raw, &id))
        defer { git_blob_free(blob) }
        guard git_blob_is_binary(blob) == 0 else { return .binary }
        let size = git_blob_rawsize(blob)
        guard size > 0 else { return .text("", truncated: false) }
        guard size <= 32_000, let content = git_blob_rawcontent(blob) else { return nil }
        let bytes = Data(bytes: content, count: Int(size))
        guard let text = String(data: bytes, encoding: .utf8) else { return .binary }
        return .text(text, truncated: false)
    }

    func fitsPreview(_ id: inout git_oid) throws -> Bool {
        var database: OpaquePointer?
        try checkGit(git_repository_odb(&database, raw))
        defer { git_odb_free(database) }
        var size = 0
        var type = GIT_OBJECT_ANY
        try checkGit(git_odb_read_header(&size, &type, database, &id))
        guard type == GIT_OBJECT_BLOB else { throw GitFailure.unsafeRepository }
        return size <= 32_000
    }
}
