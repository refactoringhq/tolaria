import CLibgit2

extension GitRepository {
    func merge(
        _ history: GitHistory,
        transport: GitTransport,
        author: GitAuthor,
        resolution: GitResolution?
    ) throws -> GitSync {
        var parent = history.local
        var incoming = history.incoming
        var base = git_oid()
        try checkGit(git_merge_base(&base, raw, &parent, &incoming))
        var local: OpaquePointer?
        var remote: OpaquePointer?
        try checkGit(git_commit_lookup(&local, raw, &parent))
        defer { git_commit_free(local) }
        try checkGit(git_commit_lookup(&remote, raw, &incoming))
        defer { git_commit_free(remote) }
        var merged: OpaquePointer?
        try checkGit(git_merge_commits(&merged, raw, local, remote, nil))
        guard let merged else { throw GitFailure.unsafeRepository }
        defer { git_index_free(merged) }
        let conflicts = GitConflict(index: merged, root: root)
        if let review = try conflicts.review(history, resolution: resolution) { return .conflicts(review) }
        try checkMergedMetadata(merged, local: local, remote: remote)
        let result = try createMerge(merged, parents: [local, remote], author: author)
        try advance(history, to: result)
        try transport.push(raw, branch: history.branch, from: history.incoming, to: result)
        return .updated
    }

    private func createMerge(_ index: OpaquePointer, parents: [OpaquePointer?], author: GitAuthor) throws -> git_oid {
        var treeID = git_oid()
        try checkGit(git_index_write_tree_to(&treeID, index, raw))
        var tree: OpaquePointer?
        try checkGit(git_tree_lookup(&tree, raw, &treeID))
        defer { git_tree_free(tree) }
        return try author.withSignature { signature in
            var commit = git_oid()
            var inputs = parents
            try checkGit(git_commit_create(
                &commit, raw, nil, signature, signature, nil, "Merge vault changes", tree, parents.count, &inputs
            ))
            return commit
        }
    }
}
