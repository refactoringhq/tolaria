import CLibgit2
import Foundation

/// Expo can drop an executable bit when writing a tracked file. An added bit still matters.
enum GitFileModes {
    /// Only the checkout handle ignores modes, after GitCheckoutCheck independently
    /// verifies the index, directory contents, disk permissions and hashes.
    static func configure(_ repo: OpaquePointer, forCheckout: Bool) throws {
        var config: OpaquePointer?
        try checkGit(git_repository_config(&config, repo))
        defer { git_config_free(config) }
        var backend: UnsafeMutablePointer<git_config_backend>?
        let modes = "[core]\nfilemode = \(!forCheckout)\n"
        try checkGit(git_config_backend_from_string(&backend, modes, modes.utf8.count, nil))
        guard let backend else { throw GitFailure.unsafeRepository }
        let result = git_config_add_backend(config, backend, GIT_CONFIG_LEVEL_APP, repo, 0)
        if result < 0 { backend.pointee.free(backend) }
        try checkGit(result)
    }

    static func hasWorktreeChange(_ entry: git_status_entry, repo: GitRepository) throws -> Bool {
        guard let delta = entry.index_to_workdir?.pointee else { return false }
        guard delta.status == GIT_DELTA_MODIFIED,
              delta.old_file.mode == GIT_FILEMODE_BLOB_EXECUTABLE.rawValue,
              delta.new_file.mode == GIT_FILEMODE_BLOB.rawValue,
              let path = String(validatingUTF8: delta.new_file.path) else { return true }
        try GitPaths.validateName(path)
        try GitPaths.requireSafeParents(path, root: repo.root)
        guard try GitPaths.itemKind(repo.root.appending(path: path)) == .typeRegular else { return true }
        let disk = try GitTree.Blob(path: path, root: repo.root, repo: repo.raw)
        return disk.id != gitID(delta.old_file.id)
    }

    static func stage(_ index: OpaquePointer) throws {
        let tracked = try GitTree(index: index).files.filter { $0.value.executable }
        try checkGit(git_index_update_all(index, nil, nil, nil))
        try checkGit(git_index_add_all(index, nil, GIT_INDEX_ADD_DEFAULT.rawValue, nil, nil))
        for path in tracked.keys {
            guard var entry = git_index_get_bypath(index, path, 0)?.pointee,
                  entry.mode == GIT_FILEMODE_BLOB.rawValue else { continue }
            entry.mode = GIT_FILEMODE_BLOB_EXECUTABLE.rawValue
            try checkGit(git_index_add(index, &entry))
        }
    }
}
