import CLibgit2
import Foundation

extension GitRepository {
    /// Stage by literal name in this handle only. Pathspec matching could
    /// accidentally capture other work for a name such as "[P]lan.md".
    func selectedTree(
        _ selection: GitCommitSelection, protecting local: Set<String>, allowing approval: GitUploadReview?
    ) throws -> OpaquePointer {
        let head = selection.review.base.head
        let parent = try selectedBase(head)
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        guard let index else { throw GitFailure.unsafeRepository }
        try requireUnstaged(index, parent: parent)
        try GitUploadReview.check(selection, protecting: local, allowing: approval)
        for file in selection.chosen {
            try Task.checkCancellation()
            try stage(file, in: index)
        }
        let staged = try GitTree(index: index)
        try selection.verify(staged, against: parent)
        try GitUploadReview.check(staged, against: head.map { ($0, parent) },
                                  protecting: local, allowing: approval)
        var identifier = git_oid()
        try checkGit(git_index_write_tree(&identifier, index))
        var tree: OpaquePointer?
        try checkGit(git_tree_lookup(&tree, raw, &identifier))
        guard let tree else { throw GitFailure.unsafeRepository }
        return tree
    }

    private func stage(_ file: GitCommitReview.File, in index: OpaquePointer) throws {
        guard try workingFile(at: file.path, before: file.before) == file else { throw GitFailure.staleReview }
        guard file.after != nil else {
            try checkGit(git_index_remove_bypath(index, file.path))
            return
        }
        try GitSelectedBlob(file, in: self).stage(in: index)
    }

    /// Serialize a new index away from the real one. A failed validation
    /// or private-file prompt must not leave files staged for another action.
    func serializedIndex(_ tree: OpaquePointer) throws -> Data {
        let scratch = root.appending(path: ".git/tolaria-index-" + UUID().uuidString)
        var options = git_index_options()
        try checkGit(git_index_options_init(&options, UInt32(GIT_INDEX_OPTIONS_VERSION)))
        options.oid_type = git_repository_oid_type(raw)
        var index: OpaquePointer?
        try checkGit(git_index_open_ext(&index, scratch.path, &options))
        defer { git_index_free(index) }
        guard let index else { throw GitFailure.unsafeRepository }
        try checkGit(git_index_read_tree(index, tree))
        try checkGit(git_index_write(index))
        defer { try? FileManager.default.removeItem(at: scratch) }
        return try Data(contentsOf: scratch)
    }
}

private extension GitCommitSelection {
    /// In particular, a directory/file replacement cannot silently delete
    /// a non-selected tracked file from the index.
    func verify(_ staged: GitTree, against parent: GitTree) throws {
        let selected = Set(chosen.map(\.id))
        guard remainder(parent, excluding: selected) == remainder(staged, excluding: selected) else {
            throw GitFailure.staleReview
        }
        for file in chosen { try verify(file, in: staged) }
    }

    func verify(_ file: GitCommitReview.File, in staged: GitTree) throws {
        let stagedBlob = staged.files[file.path]
        guard stagedBlob?.id == file.after?.id else { throw GitFailure.staleReview }
        guard let next = file.after else { return }
        let mode = next.executable || file.before?.executable == true
        guard stagedBlob?.executable == mode else { throw GitFailure.staleReview }
    }

    func remainder(_ tree: GitTree, excluding selected: Set<Data>) -> [Data: GitTree.Blob] {
        var result: [Data: GitTree.Blob] = [:]
        for (path, blob) in tree.files {
            let key = Data(path.utf8)
            if !selected.contains(key) { result[key] = blob }
        }
        return result
    }
}
