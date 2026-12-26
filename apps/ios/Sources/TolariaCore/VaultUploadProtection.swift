import Foundation

/// A path can become eligible for Git when a rule disappears, a folder moves
/// or Undo restores an old document. Keep the consent boundary outside Git and
/// independently of the visible list, which describes only files present now.
struct VaultUploadProtection: Sendable {
    let directory: URL

    init(directory: URL) {
        self.directory = directory
    }

    init(root: URL, home: URL) throws {
        directory = try VaultOperationHistory.location(root: root, home: home)
    }

    func paths() throws -> Set<String> {
        let file = try workspaceFileURL(root: directory, path: "private-paths.json")
        do {
            return try JSONDecoder().decode(Set<String>.self, from: Data(contentsOf: file))
        } catch CocoaError.fileReadNoSuchFile {
            return []
        }
    }

    func remember(_ paths: Set<String>) throws {
        guard !paths.isEmpty else { return }
        try update { $0.formUnion(paths) }
    }

    /// Run under the workspace lock before publishing a transfer, including
    /// undo and redo. Retaining the source also covers a later restore.
    func carry(_ moved: [String: String], undo: Bool) throws {
        guard !moved.isEmpty else { return }
        let pairs = moved.map { undo ? ($1.lowercased(), $0) : ($0.lowercased(), $1) }
        let redirects = Dictionary(pairs, uniquingKeysWith: { first, _ in first })
        try update { existing in
            let additions = existing.compactMap { Self.destination($0, in: redirects) }
            existing.formUnion(additions)
        }
    }

    private static func destination(_ path: String, in moves: [String: String]) -> String? {
        var prefix = path[...]
        while !prefix.isEmpty {
            if let target = moves[prefix.lowercased()] { return target + path[prefix.endIndex...] }
            guard let slash = prefix.lastIndex(of: "/") else { return nil }
            prefix = prefix[..<slash]
        }
        return nil
    }

    private func update(_ body: (inout Set<String>) -> Void) throws {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let old = try paths()
        var revised = old
        body(&revised)
        guard old != revised else { return }
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let file = try workspaceFileURL(root: directory, path: "private-paths.json")
        try JSONEncoder().encode(revised.sorted()).write(to: file, options: .atomic)
        guard try paths() == revised else { throw WorkspaceFileError.externalChange }
    }
}

extension VaultOperations {
    func retainPrivateFiles(_ paths: Set<String>) throws -> Set<String> {
        let protection = try VaultUploadProtection(root: root, home: home)
        try protection.remember(paths)
        return try protection.paths()
    }
}
