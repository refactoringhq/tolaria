import CLibgit2
import Foundation

/// A short-lived handle opened only for an explicitly selected managed working copy.
final class GitRepository {
    let raw: OpaquePointer
    let root: URL

    init(root: URL, readOnly: Bool = false) throws {
        let directory = try GitPaths.validateRoot(root)
        self.root = directory
        raw = try Self.open(directory, forCheckout: false)
        if readOnly {
            let journal = root.appending(path: ".git/tolaria-checkout.json")
            guard try GitPaths.itemKind(journal) == nil else { throw GitFailure.staleReview }
        } else {
            try recoverCheckout()
        }
    }

    deinit {
        git_repository_free(raw)
    }

    static func open(_ directory: URL, forCheckout: Bool) throws -> OpaquePointer {
        var repo: OpaquePointer?
        try checkGit(git_repository_open_ext(&repo, directory.path, GIT_REPOSITORY_OPEN_NO_SEARCH.rawValue, nil))
        guard let repo else { throw GitFailure.unsafeRepository }
        do {
            guard valid(repo, at: directory) else { throw GitFailure.unsafeRepository }
            try GitFileModes.configure(repo, forCheckout: forCheckout)
            return repo
        } catch {
            git_repository_free(repo)
            throw error
        }
    }

    func isDirty(preparingCommit: Bool = false) throws -> Bool {
        var options = git_status_options()
        try checkGit(git_status_options_init(&options, UInt32(GIT_STATUS_OPTIONS_VERSION)))
        options.update_index = GIT_INDEX_UPDATE_NONE
        options.flags = GIT_STATUS_INCLUDE_UNTRACKED.rawValue | GIT_STATUS_RECURSE_UNTRACKED_DIRS.rawValue
        var status: OpaquePointer?
        try checkGit(git_status_workdir(&status, raw, &options))
        defer { git_status_free(status) }
        var changed = false
        for position in 0..<git_status_entrycount(status) {
            guard let entry = git_status_byindex(status, position)?.pointee else { throw GitFailure.unsafeRepository }
            let edited = try GitFileModes.hasWorktreeChange(entry, repo: self)
            if preparingCommit, edited, entry.head_to_index != nil { throw GitFailure.dirty }
            if edited || entry.head_to_index != nil { changed = true }
        }
        return changed
    }

    func ensureClean() throws {
        try Task.checkCancellation()
        guard try !isDirty() else { throw GitFailure.dirty }
    }

    func commit(
        message: String, author: GitAuthor, protecting local: Set<String>, allowing approval: GitUploadReview?
    ) throws -> String {
        guard try isDirty(preparingCommit: true) else { throw GitFailure.noChanges }
        return try author.withSignature { signature in
            var options = git_commit_create_options()
            try checkGit(git_commit_create_options_init(&options, UInt32(GIT_COMMIT_CREATE_OPTIONS_VERSION)))
            options.author = signature
            options.committer = signature
            try stageAll(protecting: local, allowing: approval)
            var result = git_oid()
            try checkGit(git_commit_create_from_stage(&result, raw, message, &options))
            return gitID(result)
        }
    }

    private func stageAll(protecting local: Set<String>, allowing approval: GitUploadReview?) throws {
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        guard git_index_has_conflicts(index) == 0 else { throw GitFailure.dirty }
        guard let index else { throw GitFailure.unsafeRepository }
        try GitFileModes.stage(index)
        let tree = try GitTree(index: index)
        if !local.isEmpty || approval != nil {
            try GitUploadReview.check(tree, against: reviewBase(), protecting: local, allowing: approval)
        }
        try Task.checkCancellation()
        try checkGit(git_index_write(index))
    }

    // A staged file may already contain the new private bytes. Only the
    // committed parent can establish that a path already has this blob.
    private func reviewBase() throws -> (commit: String, tree: GitTree)? {
        let unborn = git_repository_head_unborn(raw)
        if unborn == 1 { return nil }
        try checkGit(unborn)
        let head = try reference("HEAD")
        return (gitID(head), try GitTree(commit: head, repo: raw))
    }

    private static func valid(_ repo: OpaquePointer, at root: URL) -> Bool {
        guard git_repository_state(repo) == GIT_REPOSITORY_STATE_NONE.rawValue,
              git_repository_head_detached(repo) == 0,
              let path = git_repository_workdir(repo) else { return false }
        let actual = URL(fileURLWithPath: String(cString: path)).resolvingSymlinksInPath()
        return actual.standardizedFileURL.path == root.path
    }
}
