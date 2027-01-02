import CLibgit2
import Foundation

/// A read-only authorization for a committed blob and the checkout it was
/// reviewed against. The vault writer owns the separate working-file proof.
public struct GitPulseRestore: Sendable {
    public let source: String
    fileprivate let file: GitPulse.File
    fileprivate let base: GitCommitBase

    /// Called synchronously by the vault writer after staging the local plan.
    /// No actor hop or queued editor save separates this check from publication.
    public func requireCurrent(at root: URL) throws {
        try Task.checkCancellation()
        guard git_libgit2_init() > 0 else { throw GitFailure.unsafeRepository }
        defer { _ = git_libgit2_shutdown() }
        try verifyPublication(in: GitRepository(root: root, readOnly: true))
    }

    private func verifyPublication(in repository: GitRepository) throws {
        try repository.requirePulseDestination(file.path)
        // The entire index and exact branch bytes must match the approved
        // commit and unstaged tree, even when both branches point to one SHA.
        try base.verify(repository)
    }
}

extension GitClient {
    public func pulseRestore(at root: URL, file: GitPulse.File) throws -> GitPulseRestore {
        try inspect(at: root, commit: file.commit) { repository in
            let base = try GitCommitBase(repository)
            guard base.branch == Data(file.commit.branch.utf8), file.kind != .deleted,
                  case .text(let source, truncated: false) = try repository.preview(file.after) else {
                throw GitFailure.staleReview
            }
            try repository.requireRestoreDestination(file.path, base: base)
            try base.verify(repository)
            return GitPulseRestore(source: source, file: file, base: base)
        }
    }

    public func validatePulseRestore(at root: URL, review: GitPulseRestore) throws {
        let fresh = try pulseRestore(at: root, file: review.file)
        guard fresh.base == review.base, fresh.source.utf8.elementsEqual(review.source.utf8) else {
            throw GitFailure.staleReview
        }
    }
}

private extension GitRepository {
    func requirePulseDestination(_ path: String) throws {
        try GitPaths.validateName(path)
        try GitPaths.requireSafeParents(path, root: root)
        var ignored: Int32 = 0
        try checkGit(git_ignore_path_is_ignored(&ignored, raw, path))
        guard try GitPaths.itemKind(root.appending(path: path)) == .typeRegular,
              try GitPaths.itemKind(root.appending(path: ".git/index.lock")) == nil,
              ignored == 0 else { throw GitFailure.staleReview }
    }

    func requireRestoreDestination(_ path: String, base: GitCommitBase) throws {
        try requirePulseDestination(path)
        let parent = try selectedBase(base.head)
        // A dismissed deletion or an ignored file may now occupy the same name.
        guard let entry = parent.files.index(forKey: path),
              parent.files[entry].key.utf8.elementsEqual(path.utf8),
              !parent.files[entry].value.executable else { throw GitFailure.staleReview }
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        guard let index else { throw GitFailure.unsafeRepository }
        try requireUnstaged(index, parent: parent)
    }
}
