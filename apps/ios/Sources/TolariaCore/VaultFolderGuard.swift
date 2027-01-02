import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

/// Check every directory entry, including hidden files and package contents,
/// against the operation's catalog before fingerprinting any file contents.
struct VaultFolderGuard {
    let folders: Set<String>
    var remaining: Set<String>

    private static let flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC

    mutating func verify(_ path: String, in root: URL) throws {
        var descriptor = open(root.path, Self.flags)
        guard descriptor >= 0 else { throw WorkspaceFileError.externalChange }
        // Open one component at a time so O_NOFOLLOW covers each ancestor.
        for part in path.split(separator: "/") {
            let child = openat(descriptor, String(part), Self.flags)
            close(descriptor)
            guard child >= 0 else { throw WorkspaceFileError.externalChange }
            descriptor = child
        }
        try inspect(descriptor, at: path)
        guard remaining.isEmpty else { throw WorkspaceFileError.externalChange }
    }

    /// Takes ownership of the descriptor, including on failure.
    private mutating func inspect(_ descriptor: Int32, at path: String) throws {
        guard let directory = fdopendir(descriptor) else {
            close(descriptor)
            throw WorkspaceFileError.externalChange
        }
        defer { closedir(directory) }
        while true {
            try Task.checkCancellation()
            errno = 0
            guard let entry = readdir(directory) else {
                guard errno == 0 else { throw WorkspaceFileError.externalChange }
                return
            }
            let name = try Self.filename(entry)
            if name == "." || name == ".." { continue }
            try check(name, in: descriptor, at: path + "/" + name)
        }
    }

    private mutating func check(_ name: String, in descriptor: Int32, at path: String) throws {
        guard remaining.remove(path) != nil else { throw WorkspaceFileError.externalChange }
        if folders.contains(path) {
            let child = openat(descriptor, name, Self.flags)
            guard child >= 0 else { throw WorkspaceFileError.externalChange }
            try inspect(child, at: path)
            return
        }
        var info = stat()
        guard fstatat(descriptor, name, &info, AT_SYMLINK_NOFOLLOW) == 0, info.st_mode & S_IFMT == S_IFREG else {
            throw WorkspaceFileError.externalChange
        }
    }

    private static func filename(_ entry: UnsafeMutablePointer<dirent>) throws -> String {
        let name = withUnsafeBytes(of: &entry.pointee.d_name) {
            String(bytes: $0.prefix { $0 != 0 }, encoding: .utf8)
        }
        guard let name else { throw WorkspaceFileError.externalChange }
        return name
    }
}
