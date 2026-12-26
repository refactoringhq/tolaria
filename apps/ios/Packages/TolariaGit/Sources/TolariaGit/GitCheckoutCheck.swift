import CLibgit2
import Foundation

/// libgit2's safe checkout can replace an ignored child during a directory-to-file swap.
/// Check every affected byte and all directory contents before handing it the worktree.
struct GitCheckoutCheck {
    let repo: GitRepository
    let before: GitTree
    let after: GitTree

    init(repo: GitRepository, before: git_oid, after: git_oid) throws {
        self.repo = repo
        self.before = try GitTree(commit: before, repo: repo.raw)
        self.after = try GitTree(commit: after, repo: repo.raw)
    }

    func verify(recovering: Bool) throws {
        let staged = try GitTree(repository: repo.raw)
        let names = Set(before.files.keys).union(after.files.keys).union(staged.files.keys)
        for path in names {
            let old = before.files[path]
            let target = after.files[path]
            guard valid(staged.files[path], at: path, recovering: recovering) else { throw GitFailure.dirty }
            if old != target { try verifyWorktree(path, recovering: recovering) }
        }
    }

    private func verifyWorktree(_ path: String, recovering: Bool) throws {
        try GitPaths.requireSafeParents(path, root: repo.root)
        let url = repo.root.appending(path: path)
        let kind = try GitPaths.itemKind(url)
        if kind == .typeDirectory {
            try verifyDirectory(path, recovering: recovering)
            return
        }
        let blob = kind == .typeRegular ? try GitTree.Blob(path: path, root: repo.root, repo: repo.raw) : nil
        try verifyContents(blob, at: path, recovering: recovering)
    }

    private func verifyContents(_ blob: GitTree.Blob?, at path: String, recovering: Bool) throws {
        if valid(blob, at: path, recovering: recovering) { return }
        // Only a missing disk bit is compatible with an Expo checkout. The index must match exactly.
        guard let blob, !blob.executable else { throw GitFailure.dirty }
        if blob.id == before.files[path]?.id { return }
        guard recovering, blob.id == after.files[path]?.id else { throw GitFailure.dirty }
    }

    private func valid(_ actual: GitTree.Blob?, at path: String, recovering: Bool) -> Bool {
        if actual == before.files[path] { return true }
        return recovering && actual == after.files[path]
    }

    private func verifyDirectory(_ path: String, recovering: Bool) throws {
        if recovering, after.files[path] == nil { return }
        guard before.files.keys.contains(where: { $0.hasPrefix(path + "/") }) else { throw GitFailure.dirty }
        let url = repo.root.appending(path: path)
        for name in try FileManager.default.contentsOfDirectory(atPath: url.path) {
            let child = path + "/" + name
            if try GitPaths.itemKind(url.appending(path: name)) == .typeDirectory {
                try verifyDirectory(child, recovering: false)
            } else if before.files[child] == nil {
                throw GitFailure.dirty
            }
        }
    }
}
