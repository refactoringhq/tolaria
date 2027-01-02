import Foundation
#if canImport(Darwin)
import Darwin
#else
import Glibc
#endif

/// The sharing and Files pickers receive only a private snapshot. The
/// writable inode retained by recovery never leaves operation history.
struct RecoveredExport: Identifiable, Sendable {
    let id = UUID()
    let file: PreparedFile
    let size: Int64
}

extension VaultOperations {
    nonisolated func largeRecoveredExport(_ item: RecoveredReplacement) async throws -> RecoveredExport? {
        try Task.checkCancellation()
        guard let expected = item.identity else { return nil }
        let source = try replacementSource(item)
        let input = try RecoveryStream(source, flags: O_RDONLY)
        let size = try input.size(matching: expected)
        guard size > 8 * 1024 * 1024 else { return nil }
        let name = (item.path as NSString).lastPathComponent
        guard name.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
        let file = try PreparedFile(name: name, bytes: Data())
        try input.copy(size, to: file.url)
        try Task.checkCancellation()
        guard try input.size(matching: expected) == size, try replacementSource(item) == source else {
            throw WorkspaceFileError.externalChange
        }
        return RecoveredExport(file: file, size: size)
    }

    private nonisolated func replacementSource(_ item: RecoveredReplacement) throws -> URL {
        let directory = try VaultOperationHistory.location(root: root, home: home)
        let record = try workspaceFileURL(root: directory, path: item.record.uuidString)
        guard let archive = try ReplacementRecovery(record: record) else { throw WorkspaceFileError.externalChange }
        try archive.vault.requireMatch(root)
        return try archive.validatedFile(for: item)
    }
}

private struct RecoveryStream {
    private let file: FileHandle
    private let url: URL

    init(_ url: URL, flags: Int32) throws {
        self.url = url
        let mode = flags | O_CLOEXEC | O_NONBLOCK
        #if canImport(Darwin)
        let descriptor = open(replacementDescriptorPath(url), mode | O_NOFOLLOW_ANY)
        #else
        let descriptor = open(url.path, mode | O_NOFOLLOW)
        #endif
        guard descriptor >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        file = FileHandle(fileDescriptor: descriptor, closeOnDealloc: true)
    }

    func size(matching expected: LocalVersionIdentity) throws -> Int64 {
        var info = stat()
        guard fstat(file.fileDescriptor, &info) == 0, info.st_nlink == 1, info.st_mode & S_IFMT == S_IFREG,
              UInt64(info.st_ino) == expected.number, UInt64(truncatingIfNeeded: info.st_dev) == expected.device,
              LocalVersionIdentity(url) == expected else { throw WorkspaceFileError.externalChange }
        return Int64(info.st_size)
    }

    func copy(_ count: Int64, to destination: URL) throws {
        guard let identity = LocalVersionIdentity(destination) else { throw WorkspaceFileError.externalChange }
        let output = try Self(destination, flags: O_WRONLY)
        guard try output.size(matching: identity) == 0 else { throw WorkspaceFileError.externalChange }
        let buffer = UnsafeMutableRawPointer.allocate(byteCount: 65_536, alignment: 1)
        defer { buffer.deallocate() }
        var remaining = count
        while remaining > 0 {
            try Task.checkCancellation()
            let length = read(file.fileDescriptor, buffer, Int(min(remaining, 65_536)))
            guard length > 0 else { throw CocoaError(.fileReadUnknown) }
            try output.append(buffer, count: length)
            remaining -= Int64(length)
        }
        try output.file.synchronize()
        try output.file.close()
    }

    private func append(_ buffer: UnsafeRawPointer, count: Int) throws {
        var position = 0
        while position < count {
            let written = write(file.fileDescriptor, buffer.advanced(by: position), count - position)
            guard written > 0 else { throw CocoaError(.fileWriteUnknown) }
            position += written
        }
    }
}
