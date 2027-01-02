import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

/// File provider access is scoped to one coordinated read. Never hold the
/// workspace lock while waiting for an external file to download.
enum MarkdownImportReader {
    private static let fileLimit = 2 * 1_024 * 1_024

    static func read(_ url: URL, remaining: Int) throws -> Data {
        try Task.checkCancellation()
        guard url.isFileURL, (url.host ?? "").isEmpty, url.lastPathComponent.isMarkdownPath,
              VaultOperationCatalog.validName(url.lastPathComponent) else { throw MarkdownImport.Failure.invalidFile }
        let limit = min(fileLimit, remaining)
        #if canImport(Darwin)
        return try coordinated(url, limit: limit)
        #else
        return try bytes(url, limit: limit)
        #endif
    }

    #if canImport(Darwin)
    private static func coordinated(_ url: URL, limit: Int) throws -> Data {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        if try url.resourceValues(forKeys: [.isSymbolicLinkKey]).isSymbolicLink == true {
            throw MarkdownImport.Failure.invalidFile
        }
        var error: NSError?
        var result: Result<Data, Error>?
        NSFileCoordinator().coordinate(readingItemAt: url, options: [], error: &error) { file in
            result = Result { try bytes(file, limit: limit) }
        }
        if let error { throw error }
        guard let result else { throw WorkspaceFileError.coordinationFailed }
        return try result.get()
    }
    #endif

    private static func bytes(_ url: URL, limit: Int) throws -> Data {
        try Task.checkCancellation()
        guard url.isFileURL else { throw MarkdownImport.Failure.invalidFile }
        let file = try openFile(url)
        defer { try? file.close() }
        var info = stat()
        guard fstat(file.fileDescriptor, &info) == 0, info.st_mode & S_IFMT == S_IFREG else {
            throw MarkdownImport.Failure.invalidFile
        }
        guard info.st_size <= limit else { throw MarkdownImport.Failure.tooLarge }
        var data = Data()
        while let chunk = try file.read(upToCount: min(65_536, limit - data.count + 1)), !chunk.isEmpty {
            try Task.checkCancellation()
            guard chunk.count <= limit - data.count else { throw MarkdownImport.Failure.tooLarge }
            data.append(chunk)
        }
        guard data.count == info.st_size else { throw MarkdownImport.Failure.sourceChanged }
        return data
    }

    private static func openFile(_ file: URL) throws -> FileHandle {
        var path = file.path
        let flags = O_RDONLY | O_NONBLOCK | O_CLOEXEC
        #if canImport(Darwin)
        // Apple's own /var and /tmp are aliases. No user-controlled link is allowed.
        if path.hasPrefix("/var/") || path.hasPrefix("/tmp/") { path = "/private" + path }
        let descriptor = open(path, flags | O_NOFOLLOW_ANY)
        #else
        guard file.resolvingSymlinksInPath().path == path else { throw MarkdownImport.Failure.invalidFile }
        let descriptor = open(path, flags | O_NOFOLLOW)
        #endif
        guard descriptor >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        return FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
    }
}
