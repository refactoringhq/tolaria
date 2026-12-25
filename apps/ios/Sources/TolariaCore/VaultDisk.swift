import Foundation

struct VaultFile: Sendable {
    let path: String
    let source: String?
    let modified: Date
}

struct VaultSnapshot: Sendable {
    let files: [VaultFile]
    let folders: [String]
}

actor VaultDisk {
    private let root: URL
    private let home: URL

    init(root: URL, home: URL) {
        self.root = root
        self.home = home
    }

    func snapshot() throws -> VaultSnapshot {
        let directory = try withRecoveredVault { $0.root }
        let index = try WorkspaceFileIndex(root: directory).read()
        guard let entries = index["files"] as? [[String: Any]],
              let folders = index["directories"] as? [String] else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let files = try entries.map(indexedFile) + SavedView.legacyFiles(in: directory)
        return VaultSnapshot(files: files.sorted { $0.path < $1.path }, folders: folders.sorted())
    }

    func read(_ path: String) throws -> String {
        try withRecoveredVault { store in
            let snapshot = try CoordinatedWorkspaceFile(root: store.root).read(path)
            guard let text = String(data: snapshot.data, encoding: .utf8) else {
                throw CocoaError(.fileReadInapplicableStringEncoding)
            }
            return text
        }
    }

    func save(_ write: DraftWrite) throws {
        try self.write(write.path, source: write.content, expecting: write.expected, id: write.token)
    }

    func write(_ path: String, source: String, expecting: String?, id: UUID = UUID()) throws {
        try withRecoveredVault { store in
            var writer = store
            // Check after the journal samples the old bytes, before publishing any intent.
            // Recovery rechecks that same sample under coordination before replacing the file.
            writer.afterStage = { stage in
                if stage == .prepared {
                    try verifyVaultSource(root: store.root, path: path, expected: expecting)
                }
            }
            try writer.write(path, content: source, identifier: id.uuidString)
            try verifyVaultSource(root: store.root, path: path, expected: source)
        }
    }

    func delete(_ path: String, expecting: String) throws {
        try withRecoveredVault { store in
            var removal = store.entryRecovery
            try verifyVaultSource(root: store.root, path: path, expected: expecting)
            removal.afterStage = { stage in
                if stage == .prepared {
                    try verifyVaultSource(root: store.root, path: path, expected: expecting)
                }
            }
            try removal.perform(WorkspaceEntryChange(path: path, toPath: nil, directory: false))
        }
    }

    private func withRecoveredVault<Value>(_ operation: (WorkspaceTextRecovery) throws -> Value) throws -> Value {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        try requireWorkspaceMutationRoot(store.root)
        try store.recover()
        return try operation(store)
    }

    private func indexedFile(_ record: [String: Any]) throws -> VaultFile {
        guard let path = record["relativePath"] as? String, let text = record["content"] as? String else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let modified = (record["modifiedAt"] as? Double ?? 0) / 1_000
        let textFile = !text.isEmpty || emptyTextFile(path)
        return VaultFile(path: path, source: textFile ? text : nil, modified: Date(timeIntervalSince1970: modified))
    }

    private func emptyTextFile(_ path: String) -> Bool {
        let suffix = (path as NSString).pathExtension.lowercased()
        return ["md", "markdown", "mdx", "txt", "yaml", "yml", "json", "csv", "html", "xml"].contains(suffix)
    }
}

private func verifyVaultSource(root: URL, path: String, expected: String?) throws {
    let file = try workspaceFileURL(root: root, path: path)
    let current: Data?
    do {
        current = try Data(contentsOf: file)
    } catch CocoaError.fileReadNoSuchFile {
        current = nil
    }
    guard current == expected.map({ Data($0.utf8) }) else { throw WorkspaceFileError.externalChange }
}
