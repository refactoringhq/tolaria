import CLibgit2
import Foundation

/// Drives one serial Git lane. The caller owns editor flushing and vault registration.
public actor GitClient {
    private let localRemote: URL?

    public init() {
        localRemote = nil
    }

    // Only the package's integration tests can supply a disposable file transport.
    init(localRemote: URL) {
        self.localRemote = localRemote
    }

    public static func canonicalRemote(_ url: URL) throws -> URL {
        let prefix = "https://github.com/"
        let raw = url.absoluteString
        guard raw.hasPrefix(prefix) else { throw GitFailure.invalidRemote }
        let parts = raw.dropFirst(prefix.count).split(separator: "/", omittingEmptySubsequences: false)
        let trailingSlash = parts.count == 3 && parts.last?.isEmpty == true
        guard parts.count == 2 || trailingSlash else { throw GitFailure.invalidRemote }
        let owner = String(parts[0])
        let name = String(parts[1])
        let repo = name.hasSuffix(".git") ? String(name.dropLast(4)) : name
        guard validComponent(owner), validComponent(repo),
              let result = URL(string: "\(prefix)\(owner)/\(repo).git") else { throw GitFailure.invalidRemote }
        return result
    }

    public func clone(
        remote: URL,
        to root: URL,
        token: String? = nil,
        progress: GitProgressHandler? = nil
    ) throws {
        let connection = try connection(remote, token: token, progress: progress)
        try perform {
            guard root.isFileURL else { throw GitFailure.unsafeRepository }
            let manager = FileManager.default
            guard !manager.fileExists(atPath: root.path) else { throw GitFailure.destinationExists }
            let parent = root.deletingLastPathComponent()
            try manager.createDirectory(at: parent, withIntermediateDirectories: true)
            let staging = parent.appending(path: ".clone-\(UUID().uuidString)")
            try manager.createDirectory(at: staging, withIntermediateDirectories: false)
            defer { try? manager.removeItem(at: staging) }
            try connection.clone(into: staging)
            try Task.checkCancellation()
            try manager.moveItem(at: staging, to: root)
        }
    }

    public func isDirty(at root: URL) throws -> Bool {
        try perform { try GitRepository(root: root).isDirty() }
    }

    public func commit(
        at root: URL, message: String, author: GitAuthor,
        protecting local: Set<String> = [], allowing approval: GitUploadReview? = nil
    ) throws -> String {
        guard !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              !message.utf8.contains(0) else { throw GitFailure.emptyMessage }
        return try perform {
            let repo = try GitRepository(root: root)
            return try repo.commit(message: message, author: author, protecting: local, allowing: approval)
        }
    }

    public func sync(
        at root: URL,
        remote: URL,
        token: String? = nil,
        author: GitAuthor,
        resolution: GitResolution? = nil,
        progress: GitProgressHandler? = nil
    ) throws -> GitSync {
        let transport = try connection(remote, token: token, progress: progress)
        return try perform {
            let repo = try GitRepository(root: root)
            return try repo.sync(using: transport, author: author, resolution: resolution)
        }
    }

    private static func validComponent(_ part: String) -> Bool {
        guard !part.isEmpty, part != ".", part != ".." else { return false }
        let permitted = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.-")
        return part.unicodeScalars.allSatisfy(permitted.contains)
    }

    private func connection(_ remote: URL, token: String?, progress: GitProgressHandler?) throws -> GitTransport {
        if let localRemote, remote == localRemote, remote.isFileURL, token == nil {
            return GitTransport(remote: remote, token: nil, progress: progress)
        }
        let remote = try Self.canonicalRemote(remote)
        return GitTransport(remote: remote, token: token, progress: progress)
    }

    func perform<T>(_ action: () throws -> T) throws -> T {
        try Task.checkCancellation()
        guard git_libgit2_init() > 0 else { throw GitFailure.unsafeRepository }
        defer { _ = git_libgit2_shutdown() }
        return try action()
    }
}
