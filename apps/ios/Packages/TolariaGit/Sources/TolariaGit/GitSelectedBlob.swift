import CLibgit2
import Foundation

/// A path is mutable. Check and stage the same private buffer, including
/// the result of Git's clean filters, before writing any blob to the ODB.
struct GitSelectedBlob {
    let path: String
    let bytes: Data
    let executable: Bool

    init(_ file: GitCommitReview.File, in repo: GitRepository) throws {
        path = file.path
        try GitPaths.requireSafeParents(file.path, root: repo.root)
        let url = repo.root.appending(path: file.path)
        guard let after = file.after, try GitPaths.itemKind(url) == .typeRegular else { throw GitFailure.staleReview }
        let source = try FileHandle(forReadingFrom: url)
        defer { try? source.close() }
        let raw = try source.readToEnd() ?? Data()
        guard try Self.id(raw, in: repo) == file.rawID else { throw GitFailure.staleReview }
        bytes = try Self.clean(raw, at: path, in: repo)
        guard try Self.id(bytes, in: repo) == after.id else { throw GitFailure.staleReview }
        executable = after.executable || file.before?.executable == true
    }

    func stage(in index: OpaquePointer) throws {
        try Task.checkCancellation()
        try path.withCString { name in
            var entry = git_index_entry()
            entry.path = name
            entry.mode = executable ? GIT_FILEMODE_BLOB_EXECUTABLE.rawValue : GIT_FILEMODE_BLOB.rawValue
            try bytes.withUnsafeBytes { buffer in
                try checkGit(git_index_add_from_buffer(index, &entry, buffer.baseAddress, buffer.count))
            }
        }
    }

    static func id(_ bytes: Data, in repo: GitRepository) throws -> String {
        var actual = git_oid()
        var options = git_object_id_options()
        try checkGit(git_object_id_options_init(&options, UInt32(GIT_OBJECT_ID_OPTIONS_VERSION)))
        options.oid_type = git_repository_oid_type(repo.raw)
        try bytes.withUnsafeBytes { buffer in
            try checkGit(git_object_id_from_buffer(&actual, buffer.baseAddress, buffer.count, &options))
        }
        return gitID(actual)
    }

    private static func clean(_ bytes: Data, at path: String, in repo: GitRepository) throws -> Data {
        var filters: OpaquePointer?
        try checkGit(git_filter_list_load(&filters, repo.raw, nil, path, GIT_FILTER_TO_ODB, 0))
        guard let filters else { return bytes }
        defer { git_filter_list_free(filters) }
        var result = git_buf()
        defer { git_buf_dispose(&result) }
        try bytes.withUnsafeBytes { buffer in
            let input = buffer.bindMemory(to: CChar.self)
            try checkGit(git_filter_list_apply_to_buffer(&result, filters, input.baseAddress, input.count))
        }
        guard result.size > 0 else { return Data() }
        guard let start = result.ptr else { throw GitFailure.unsafeRepository }
        return Data(bytes: start, count: result.size)
    }
}
