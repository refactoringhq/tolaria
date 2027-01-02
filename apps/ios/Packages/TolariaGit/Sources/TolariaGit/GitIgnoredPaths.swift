import CLibgit2
import Foundation

extension GitClient {
    /// Include regular files skipped by the note index, before acknowledging a sync or staging a commit.
    public func localFiles(
        at root: URL, among paths: [String], verifyingTracked: Bool = false
    ) throws -> Set<String> {
        try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            let inventory = try repo.worktreeFiles().union(paths)
            let ignored = try repo.ignoredPaths(among: Array(inventory), verifyingTracked: verifyingTracked)
            // Tracked files can change while the workspace reloads after sync.
            if verifyingTracked { try repo.ensureClean() }
            return ignored
        }
    }

    /// Resolve exclusions only for the caller's vault inventory. No network, staging or checkout.
    public func ignoredPaths(
        at root: URL, among paths: [String], verifyingTracked: Bool = false
    ) throws -> Set<String> {
        guard !paths.isEmpty else { return [] }
        return try perform {
            let repo = try GitRepository(root: root, readOnly: true)
            return try repo.ignoredPaths(among: paths, verifyingTracked: verifyingTracked)
        }
    }
}

private extension GitRepository {
    // The workspace index omits hidden files, packages and dependencies. Enumerate
    // names only, deferring ignore rules and tracked-file exceptions to libgit2.
    func worktreeFiles() throws -> Set<String> {
        var files = Set<String>()
        var folders = [""]
        while let folder = folders.popLast() {
            try Task.checkCancellation()
            let names = try children(of: folder)
            for name in names where name.lowercased() != ".git" {
                try Task.checkCancellation()
                let path = folder.isEmpty ? name : folder + "/" + name
                let file = root.appending(path: path, directoryHint: .notDirectory)
                switch try GitPaths.itemKind(file) {
                case .typeDirectory: folders.append(path)
                case .typeRegular: files.insert(path)
                default: throw GitFailure.dirty
                }
            }
        }
        return files
    }

    private func children(of path: String) throws -> [String] {
        if !path.isEmpty { try GitPaths.requireSafeParents(path, root: root) }
        let directory = path.isEmpty ? root : root.appending(path: path, directoryHint: .isDirectory)
        guard try GitPaths.itemKind(directory) == .typeDirectory else { throw GitFailure.dirty }
        return try FileManager.default.contentsOfDirectory(atPath: directory.path)
    }

    func ignoredPaths(among paths: [String], verifyingTracked: Bool) throws -> Set<String> {
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, raw))
        defer { git_index_free(index) }
        guard let index else { throw GitFailure.unsafeRepository }
        var result = Set<String>()
        for path in paths {
            try Task.checkCancellation()
            guard !path.utf8.contains(0) else { throw GitFailure.unsafeRepository }
            // Rules can also match files that were already tracked. Only untracked files are excluded.
            guard git_index_get_bypath(index, path, 0) == nil else { continue }
            if try ignoredFile(path, verifyingTracked: verifyingTracked) { result.insert(path) }
        }
        return result
    }

    func ignoredFile(_ path: String, verifyingTracked: Bool) throws -> Bool {
        try GitPaths.validateName(path)
        try GitPaths.requireSafeParents(path, root: root)
        guard try GitPaths.itemKind(root.appending(path: path)) == .typeRegular else { return false }
        var ignored: Int32 = 0
        try checkGit(git_ignore_path_is_ignored(&ignored, raw, path))
        // A checkout can remove an ignore rule, making an existing file newly eligible for commit.
        if verifyingTracked, ignored == 0 { throw GitFailure.dirty }
        return ignored == 1
    }
}
