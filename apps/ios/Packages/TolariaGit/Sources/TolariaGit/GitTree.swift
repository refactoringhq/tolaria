import CLibgit2
import Foundation

struct GitTree {
    struct Blob: Equatable {
        let id: String
        let executable: Bool

        init(_ entry: git_index_entry) throws {
            let mode = entry.mode
            guard mode == GIT_FILEMODE_BLOB.rawValue || mode == GIT_FILEMODE_BLOB_EXECUTABLE.rawValue else {
                throw GitFailure.unsafeRepository
            }
            id = gitID(entry.id)
            executable = mode == GIT_FILEMODE_BLOB_EXECUTABLE.rawValue
        }

        init(path: String, root: URL, repo: OpaquePointer) throws {
            let url = root.appending(path: path)
            var oid = git_oid()
            try checkGit(git_repository_hashfile(&oid, repo, path, GIT_OBJECT_BLOB, path))
            id = gitID(oid)
            let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
            let permissions = attributes[.posixPermissions] as? NSNumber
            executable = (permissions?.intValue ?? 0) & 0o100 != 0
        }
    }

    let files: [String: Blob]

    init() { files = [:] }

    init(index: OpaquePointer) throws {
        var values: [String: Blob] = [:]
        var names: Set<String> = []
        for offset in 0..<git_index_entrycount(index) {
            guard let item = git_index_get_byindex(index, offset),
                  let path = String(validatingUTF8: item.pointee.path) else { throw GitFailure.unsafeRepository }
            try GitPaths.validateName(path)
            guard names.insert(path.lowercased()).inserted else { throw GitFailure.unsafeRepository }
            values[path] = try Blob(item.pointee)
        }
        files = values
    }

    init(commit: git_oid, repo: OpaquePointer) throws {
        let index = try Self.commitIndex(commit, repo: repo)
        defer { git_index_free(index) }
        try self.init(index: index)
    }

    static func commitIndex(_ commit: git_oid, repo: OpaquePointer) throws -> OpaquePointer {
        var id = commit
        var object: OpaquePointer?
        try checkGit(git_commit_lookup(&object, repo, &id))
        defer { git_commit_free(object) }
        var tree: OpaquePointer?
        try checkGit(git_commit_tree(&tree, object))
        defer { git_tree_free(tree) }
        let index = try Self.temporaryIndex(repo)
        let result = git_index_read_tree(index, tree)
        if result != 0 { git_index_free(index) }
        try checkGit(result)
        return index
    }

    init(repository: OpaquePointer) throws {
        var index: OpaquePointer?
        try checkGit(git_repository_index(&index, repository))
        guard let index else { throw GitFailure.unsafeRepository }
        defer { git_index_free(index) }
        guard git_index_has_conflicts(index) == 0 else { throw GitFailure.dirty }
        try self.init(index: index)
    }

    private static func temporaryIndex(_ repo: OpaquePointer) throws -> OpaquePointer {
        var options = git_index_options()
        try checkGit(git_index_options_init(&options, UInt32(GIT_INDEX_OPTIONS_VERSION)))
        options.oid_type = git_repository_oid_type(repo)
        var index: OpaquePointer?
        try checkGit(git_index_new_ext(&index, &options))
        guard let index else { throw GitFailure.unsafeRepository }
        return index
    }
}
