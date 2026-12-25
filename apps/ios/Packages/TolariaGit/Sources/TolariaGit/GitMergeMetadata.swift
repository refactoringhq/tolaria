import CLibgit2
import Foundation

extension GitRepository {
    /// A clean textual merge can still synthesize an invalid document. Inspect only
    /// new blob contents before creating a commit or touching the on-disk index.
    func checkMergedMetadata(_ index: OpaquePointer, local: OpaquePointer?, remote: OpaquePointer?) throws {
        var ours: OpaquePointer?
        var theirs: OpaquePointer?
        try checkGit(git_commit_tree(&ours, local))
        defer { git_tree_free(ours) }
        try checkGit(git_commit_tree(&theirs, remote))
        defer { git_tree_free(theirs) }
        for offset in 0..<git_index_entrycount(index) {
            try Task.checkCancellation()
            guard let item = git_index_get_byindex(index, offset) else { throw GitFailure.unsafeRepository }
            try checkDocument(item.pointee, ours: ours, theirs: theirs)
        }
    }

    private func checkDocument(_ entry: git_index_entry, ours: OpaquePointer?, theirs: OpaquePointer?) throws {
        guard let path = String(validatingUTF8: entry.path) else { throw GitFailure.unsafeRepository }
        guard let kind = MergedDocument(path: path) else { return }
        if try inherited(entry, from: ours) || inherited(entry, from: theirs) { return }
        var id = entry.id
        var blob: OpaquePointer?
        try checkGit(git_blob_lookup(&blob, raw, &id))
        defer { git_blob_free(blob) }
        let count = git_blob_rawsize(blob)
        guard count > 0 else { return try kind.validate(Data()) }
        guard let bytes = git_blob_rawcontent(blob), let size = Int(exactly: count) else {
            throw GitFailure.unsafeRepository
        }
        try kind.validate(Data(bytes: bytes, count: size))
    }

    private func inherited(_ item: git_index_entry, from tree: OpaquePointer?) throws -> Bool {
        var previous: OpaquePointer?
        let status = git_tree_entry_bypath(&previous, tree, item.path)
        if status == GIT_ENOTFOUND.rawValue { return false }
        try checkGit(status)
        defer { git_tree_entry_free(previous) }
        var id = item.id
        return git_oid_equal(&id, git_tree_entry_id(previous)) == 1
    }
}
