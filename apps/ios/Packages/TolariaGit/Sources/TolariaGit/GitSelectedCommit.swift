import CLibgit2
import Foundation

extension GitRepository {
    func publish(
        _ selection: GitCommitSelection, message: String, author: GitAuthor,
        protecting local: Set<String>, allowing approval: GitUploadReview?
    ) throws -> String {
        try selection.review.base.verify(self)
        guard try commitReview() == selection.review else { throw GitFailure.staleReview }
        let tree = try selectedTree(selection, protecting: local, allowing: approval)
        defer { git_tree_free(tree) }
        let bytes = try serializedIndex(tree)
        return try author.withSignature { signature in
            var parent: OpaquePointer?
            if let identifier = selection.review.base.head {
                var head = try pulseID(identifier)
                try checkGit(git_commit_lookup(&parent, raw, &head))
            }
            defer { git_commit_free(parent) }
            var id = git_oid()
            let count = parent == nil ? 0 : 1
            try checkGit(git_commit_create(&id, raw, nil, signature, signature, nil, message, tree, count, &parent))
            let update = GitSelectedCommit(repo: self, review: selection.review, index: bytes)
            try update.publish(&id, signature: signature)
            return gitID(id)
        }
    }
}

private struct GitSelectedCommit {
    let repo: GitRepository
    let review: GitCommitReview
    let index: Data

    func publish(_ id: inout git_oid, signature: UnsafePointer<git_signature>) throws {
        let lease = try GitSelectedLease.begin(review, target: gitID(id), index: index)
        do {
            try lease.acquire()
            try install(&id, signature: signature, using: lease)
        } catch {
            try lease.settle(in: repo)
            throw error
        }
        try lease.settle(in: repo)
    }

    private func install(
        _ id: inout git_oid, signature: UnsafePointer<git_signature>, using lease: GitSelectedLease
    ) throws {
        let branch = "refs/heads/" + review.branch
        var transaction: OpaquePointer?
        try checkGit(git_transaction_new(&transaction, repo.raw))
        defer { git_transaction_free(transaction) }
        try checkGit(git_transaction_lock_ref(transaction, branch))
        try lease.witnessBranch()
        try checkGit(git_transaction_set_target(transaction, branch, &id, signature, "commit"))
        let fresh = try GitRepository(root: repo.root, readOnly: true, publishingSelection: true)
        guard try fresh.commitReview() == review else { throw GitFailure.staleReview }
        try Task.checkCancellation()
        try lease.install()
        let result = git_transaction_commit(transaction)
        if result != 0, try fresh.selectedParent() != gitID(id) { try checkGit(result) }
    }
}
