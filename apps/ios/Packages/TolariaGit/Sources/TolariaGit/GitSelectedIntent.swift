import CLibgit2
import Foundation

/// Only a prepared index is reversible. No working file is ever restored.
struct GitSelectedIntent: Codable {
    let version: Int
    let token: UUID
    let branch: String
    let device: UInt64
    let directory: UInt64
    let parent: String?
    let target: String
    let original: Data?
    let candidate: Data

    init(_ review: GitCommitReview, target: String, index: Data) {
        version = 1
        token = UUID()
        branch = review.branch
        device = review.base.device
        directory = review.base.directory
        parent = review.base.head
        self.target = target
        original = review.base.index
        candidate = index
    }

    func verify(_ repo: GitRepository) throws -> GitCommitBase {
        let base = try GitCommitBase(repo)
        guard version == 1, base.device == device, base.directory == directory, base.branch == Data(branch.utf8),
              base.head == parent || base.head == target else { throw GitFailure.staleReview }
        return base
    }
}

/// A lock is ours only when its private witness names the same regular
/// file. A stale PID, matching contents or a matching path is not proof.
struct GitSelectedFiles {
    let directory: URL
    let intent: GitSelectedIntent

    init(_ directory: URL, intent: GitSelectedIntent) throws {
        var valid: Int32 = 0
        try checkGit(git_reference_name_is_valid(&valid, "refs/heads/" + intent.branch))
        guard valid == 1, !intent.branch.utf8.contains(0) else { throw GitFailure.unsafeRepository }
        try GitPaths.validateName(intent.branch)
        try GitPaths.requireSafeParents("refs/heads/" + intent.branch, root: directory)
        self.directory = directory
        self.intent = intent
    }

    static func journal(_ directory: URL) -> URL { directory.appending(path: "tolaria-selected-commit.json") }

    var journal: URL { Self.journal(directory) }
    var index: URL { directory.appending(path: "index") }
    var indexLock: URL { directory.appending(path: "index.lock") }
    var headLock: URL { directory.appending(path: "HEAD.lock") }
    var branchLock: URL { directory.appending(path: "refs/heads/" + intent.branch + ".lock") }
    var owner: URL { witness("owner") }
    var branch: URL { witness("branch") }
    var candidate: URL { witness("index") }
    var ready: URL { witness("ready") }

    private func witness(_ suffix: String) -> URL {
        directory.appending(path: "tolaria-" + intent.token.uuidString + "-" + suffix)
    }

    func requireLocks() throws {
        guard try Self.sameFile(journal, owner), try Self.sameFile(indexLock, owner),
              try Self.sameFile(headLock, owner), try Self.sameFile(branchLock, branch) else {
            throw GitFailure.staleReview
        }
    }

    func release() throws {
        try release(branchLock, ownedBy: branch)
        try release(headLock, ownedBy: owner)
        try release(indexLock, ownedBy: owner)
        try release(ready, ownedBy: candidate)
        try release(journal, ownedBy: owner)
        // Unlink only private files. Never recursively remove a substituted directory.
        for file in [branch, candidate, owner] { _ = unlink(file.path) }
    }

    private func release(_ file: URL, ownedBy witness: URL) throws {
        guard try Self.sameFile(file, witness) else { return }
        guard unlink(file.path) == 0 else { throw GitFailure.staleReview }
    }

    static func sameFile(_ file: URL, _ witness: URL) throws -> Bool {
        guard try GitPaths.itemKind(file) == .typeRegular, try GitPaths.itemKind(witness) == .typeRegular else {
            return false
        }
        var actual = stat()
        var owner = stat()
        guard lstat(file.path, &actual) == 0, lstat(witness.path, &owner) == 0 else { throw GitFailure.staleReview }
        return actual.st_dev == owner.st_dev && actual.st_ino == owner.st_ino
    }
}
