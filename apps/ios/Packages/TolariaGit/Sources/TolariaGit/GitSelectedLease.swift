import Foundation

/// The advisory lock lives as long as this descriptor. A second client
/// cannot recover an active operation. A process exit releases it.
final class GitSelectedLease {
    private let files: GitSelectedFiles
    private let handle: FileHandle
    private var intent: GitSelectedIntent { files.intent }

    private init(_ files: GitSelectedFiles, locking handle: FileHandle) throws {
        self.files = files
        self.handle = handle
        guard flock(handle.fileDescriptor, LOCK_EX | LOCK_NB) == 0 else { throw GitFailure.dirty }
    }

    deinit { try? handle.close() }

    static func pending(at root: URL) throws -> Bool {
        try GitPaths.itemKind(GitSelectedFiles.journal(root.appending(path: ".git"))) != nil
    }

    static func begin(_ review: GitCommitReview, target: String, index: Data) throws -> GitSelectedLease {
        let intent = GitSelectedIntent(review, target: target, index: index)
        let files = try GitSelectedFiles(review.base.root.appending(path: ".git"), intent: intent)
        try JSONEncoder().encode(intent).write(to: files.owner, options: .withoutOverwriting)
        do {
            let lease = try Self(files, locking: FileHandle(forReadingFrom: files.owner))
            try FileManager.default.linkItem(at: files.owner, to: files.journal)
            return lease
        } catch {
            _ = unlink(files.owner.path)
            throw error
        }
    }

    static func recover(in repo: GitRepository) throws {
        let directory = repo.root.appending(path: ".git")
        let journal = GitSelectedFiles.journal(directory)
        guard let kind = try GitPaths.itemKind(journal) else { return }
        guard kind == .typeRegular else { throw GitFailure.unsafeRepository }
        let handle = try FileHandle(forReadingFrom: journal)
        let intent = try JSONDecoder().decode(GitSelectedIntent.self, from: handle.readToEnd() ?? Data())
        let files = try GitSelectedFiles(directory, intent: intent)
        let lease = try Self(files, locking: handle)
        guard try GitSelectedFiles.sameFile(journal, files.owner) else { throw GitFailure.staleReview }
        _ = try intent.verify(repo)
        try lease.settle(in: repo)
    }

    func acquire() throws {
        try FileManager.default.linkItem(at: files.owner, to: files.indexLock)
        try FileManager.default.linkItem(at: files.owner, to: files.headLock)
    }

    /// libgit2 creates the branch lock. No index change may begin until
    /// that exact inode has an independent witness for recovery.
    func witnessBranch() throws {
        try FileManager.default.linkItem(at: files.branchLock, to: files.branch)
        try files.requireLocks()
    }

    func install() throws {
        try files.requireLocks()
        try intent.candidate.write(to: files.candidate, options: .withoutOverwriting)
        try FileManager.default.linkItem(at: files.candidate, to: files.ready)
        guard try GitSelectedFiles.sameFile(files.ready, files.candidate),
              rename(files.ready.path, files.index.path) == 0 else { throw GitFailure.staleReview }
    }

    func settle(in repo: GitRepository) throws {
        if try GitPaths.itemKind(files.candidate) != nil { try reconcileIndex(in: repo) }
        try files.release()
    }

    private func reconcileIndex(in repo: GitRepository) throws {
        let current = try intent.verify(repo)
        if current.head == intent.target {
            guard current.index == intent.candidate else { throw GitFailure.staleReview }
        } else if current.index != intent.original {
            try rollback(current, in: repo)
        }
    }

    private func rollback(_ current: GitCommitBase, in repo: GitRepository) throws {
        guard current.index == intent.candidate, try GitSelectedFiles.sameFile(files.index, files.candidate) else {
            throw GitFailure.staleReview
        }
        // An unsuccessful reference update may already have released its
        // lock. Reacquire exclusively, never replace an existing lock.
        if try GitPaths.itemKind(files.branchLock) == nil {
            try FileManager.default.linkItem(at: files.branch, to: files.branchLock)
        }
        try files.requireLocks()
        try current.verify(repo)
        guard try GitSelectedFiles.sameFile(files.index, files.candidate) else { throw GitFailure.staleReview }
        if let original = intent.original {
            try original.write(to: files.index, options: .atomic)
        } else {
            guard unlink(files.index.path) == 0 else { throw GitFailure.staleReview }
        }
    }
}
