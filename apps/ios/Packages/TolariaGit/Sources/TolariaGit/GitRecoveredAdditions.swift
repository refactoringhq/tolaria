import CLibgit2
import Foundation

/// A stopped Expo checkout may have written a new file without updating the
/// index. Teach safe checkout about that file without overwriting it on disk.
final class GitRecoveredAdditions {
    let baseline: OpaquePointer
    private let names: Set<String>
    private let checks: GitCheckoutCheck

    init?(checks: GitCheckoutCheck, before: git_oid, target: git_oid) throws {
        let added = Set(checks.after.files.keys).subtracting(checks.before.files.keys)
        let present = try added.filter { try Self.matches($0, checks: checks) }
        guard !present.isEmpty else { return nil }

        let source = try GitTree.commitIndex(target, repo: checks.repo.raw)
        defer { git_index_free(source) }
        let base = try GitTree.commitIndex(before, repo: checks.repo.raw)
        do {
            try Self.copy(present, from: source, to: base)
            let expected = Self.expectedBaseline(checks, adding: present)
            guard try GitTree(index: base).files == expected else { throw GitFailure.dirty }
        } catch {
            git_index_free(base)
            throw error
        }
        baseline = base
        names = present
        self.checks = checks
    }

    deinit {
        git_index_free(baseline)
    }

    /// Safe checkout updates the other entries in memory. Publish only a complete target.
    func publish(in handle: OpaquePointer) throws {
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, handle))
        guard let index else { throw GitFailure.unsafeRepository }
        defer { git_index_free(index) }
        guard try names.allSatisfy({ try Self.matches($0, checks: checks) }) else { throw GitFailure.dirty }
        try Self.copy(names, from: baseline, to: index)
        guard try GitTree(index: index).files == checks.after.files else { throw GitFailure.dirty }
        try checkGit(git_index_write(index))
    }

    /// Adding a file can replace only an ancestor or its former children.
    private static func expectedBaseline(
        _ checks: GitCheckoutCheck, adding names: Set<String>
    ) -> [String: GitTree.Blob] {
        let directories = Set(names.flatMap(parents))
        var result = checks.before.files.filter { path, _ in
            !directories.contains(path) && names.isDisjoint(with: parents(path))
        }
        for path in names { result[path] = checks.after.files[path] }
        return result
    }

    private static func parents(_ path: String) -> [String] {
        path.indices.filter { path[$0] == "/" }.map { String(path[..<$0]) }
    }

    private static func copy(_ names: Set<String>, from source: OpaquePointer, to index: OpaquePointer) throws {
        for path in names {
            guard let entry = git_index_get_bypath(source, path, 0) else { throw GitFailure.dirty }
            try checkGit(git_index_add(index, entry))
        }
    }

    private static func matches(_ path: String, checks: GitCheckoutCheck) throws -> Bool {
        let repo = checks.repo
        try GitPaths.requireSafeParents(path, root: repo.root)
        guard try GitPaths.itemKind(repo.root.appending(path: path)) == .typeRegular else { return false }
        let disk = try GitTree.Blob(path: path, root: repo.root, repo: repo.raw)
        guard let target = checks.after.files[path], disk.id == target.id,
              !disk.executable || target.executable else { throw GitFailure.dirty }
        return true
    }
}
