import Foundation

/// Managed vaults use a real worktree with an in-place .git directory.
enum GitPaths {
    static func validateRoot(_ root: URL) throws -> URL {
        guard root.isFileURL, try itemKind(root) == .typeDirectory else { throw GitFailure.unsafeRepository }
        let directory = root.standardizedFileURL.resolvingSymlinksInPath()
        let metadata = directory.appending(path: ".git")
        guard try itemKind(metadata) == .typeDirectory else { throw GitFailure.unsafeRepository }
        try checkLinks(in: metadata)
        try checkLinks(in: metadata.appending(path: "objects"))
        try checkLinks(in: metadata.appending(path: "objects/info"))
        try checkLinks(in: metadata.appending(path: "refs"), recursive: true)
        try checkLinks(in: metadata.appending(path: "logs"), recursive: true)
        try rejectAlternateStores(metadata)
        return directory
    }

    static func itemKind(_ url: URL) throws -> FileAttributeType? {
        var info = stat()
        guard lstat(url.path, &info) == 0 else {
            if errno == ENOENT || errno == ENOTDIR { return nil }
            throw GitFailure.unsafeRepository
        }
        switch info.st_mode & S_IFMT {
        case S_IFREG: return .typeRegular
        case S_IFDIR: return .typeDirectory
        default: throw GitFailure.unsafeRepository
        }
    }

    static func validateName(_ path: String) throws {
        for part in path.split(separator: "/", omittingEmptySubsequences: false) {
            guard !part.isEmpty, part != ".", part != "..", part.lowercased() != ".git" else {
                throw GitFailure.unsafeRepository
            }
        }
    }

    static func requireSafeParents(_ path: String, root: URL) throws {
        var directory = root
        for part in path.split(separator: "/").dropLast() {
            directory.append(path: String(part))
            guard try itemKind(directory) == .typeDirectory else { return }
        }
    }

    private static func checkLinks(in folder: URL, recursive: Bool = false) throws {
        guard try itemKind(folder) != nil else { return }
        let children = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        for child in children {
            let kind = try itemKind(child)
            if recursive, kind == .typeDirectory { try checkLinks(in: child, recursive: true) }
        }
    }

    private static func rejectAlternateStores(_ metadata: URL) throws {
        for path in ["commondir", "objects/info/alternates", "objects/info/http-alternates"] {
            guard try itemKind(metadata.appending(path: path)) == nil else { throw GitFailure.unsafeRepository }
        }
    }
}
