import Foundation

struct VaultFile: Sendable {
    let path: String
    let source: String?
    let modified: Date
    var created: Date?
    var textDigest: String?
    var baseView: SavedView?
}

struct VaultSnapshot: Sendable {
    let files: [VaultFile]
    let folders: [String]
}

actor VaultDisk {
    let root: URL
    let home: URL

    init(root: URL, home: URL) {
        self.root = root
        self.home = home
    }

    func keepBoth(_ draft: DraftBuffer, session: UUID? = nil) throws -> Note {
        let store = try managedWorkspaceText(root.absoluteString, home: home)
        return try DraftConflict(store: store, home: home).preserve(draft, session: session)
    }

    func snapshot() throws -> VaultSnapshot {
        try snapshot(basesEnabled: UserDefaults.standard.bool(forKey: "ff_obsidian_bases"))
    }

    func snapshot(basesEnabled: Bool) throws -> VaultSnapshot {
        let directory = try withRecoveredVault { $0.root }
        let index = try WorkspaceFileIndex(root: directory).read()
        guard let entries = index["files"] as? [[String: Any]],
              let folders = index["directories"] as? [String] else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let files = try entries.map { record in
            var file = try indexedFile(record)
            if basesEnabled { file.readBase(in: directory, size: record["size"] as? Int ?? .max) }
            return file
        } + SavedView.legacyFiles(in: directory)
        return VaultSnapshot(files: files.sorted { $0.path < $1.path }, folders: Self.folderOrder(folders))
    }

    // Group an entire subtree before the next sibling, even if a space in
    // the sibling's name sorts before "/". Prepare the components off the UI thread.
    private static func folderOrder(_ paths: [String]) -> [String] {
        let entries = paths.map { (path: $0, names: $0.split(separator: "/").map(String.init)) }
        return entries.sorted { left, right in
            left.names.lexicographicallyPrecedes(right.names) { lhs, rhs in
                guard lhs != rhs else { return false }
                let order = lhs.localizedStandardCompare(rhs)
                return order == .orderedSame ? lhs < rhs : order == .orderedAscending
            }
        }.map(\.path)
    }

    func read(_ path: String) throws -> String {
        try withRecoveredVault { store in
            let snapshot = try CoordinatedWorkspaceFile(root: store.root).read(path)
            guard let text = workspaceUTF8(snapshot.data) else {
                throw CocoaError(.fileReadInapplicableStringEncoding)
            }
            return text
        }
    }

    /// Recovery stays serialized. Once the root is valid, a delayed provider
    /// read must not own the draft writer or the global mutation lock.
    func readSelection(
        _ path: String, sample: @Sendable (CoordinatedWorkspaceFile, String) throws -> WorkspaceFileSnapshot = {
            try $0.read($1)
        }
    ) async throws -> String {
        try Task.checkCancellation()
        guard path.isMarkdownPath else { throw WorkspaceFileError.invalidPath }
        let directory = try withRecoveredVault { $0.root }
        return try await Self.sampleText(in: directory, path: path, using: sample)
    }

    nonisolated private static func sampleText(
        in directory: URL, path: String,
        using sample: @Sendable (CoordinatedWorkspaceFile, String) throws -> WorkspaceFileSnapshot
    ) async throws -> String {
        try Task.checkCancellation()
        try requireWorkspaceMutationRoot(directory)
        let file = try sample(CoordinatedWorkspaceFile(root: directory), path)
        try Task.checkCancellation()
        guard let text = workspaceUTF8(file.data) else {
            throw CocoaError(.fileReadInapplicableStringEncoding)
        }
        return text
    }

    private struct WriteSpec {
        let path: String
        let source: String
        let expecting: String?
        let id: UUID
    }

    @discardableResult
    func save(
        _ write: DraftWrite,
        afterStage: @escaping @Sendable (WorkspaceTextWriteStage) throws -> Void = { _ in }
    ) throws -> VaultChange {
        try withRecoveredVault { store in
            let location = try VaultOperationHistory.location(root: root, home: home)
            let settings = VaultListStore(home: home, root: root)
            let history = try VaultOperationHistory(store: store, directory: location, settings: settings,
                                                    retrying: write.token, afterStep: { _ in })
            try history.stageDraft(write, requiresUndoProof: !write.expected.utf8.elementsEqual(write.content.utf8))
            let spec = WriteSpec(path: write.path, source: write.content, expecting: write.expected, id: write.token)
            let capture = LocalVersionCapture(root: store.root, path: write.path, pending: (write.token, location))
            try publish(spec, store: store, observer: capture.observe, afterStage: afterStage)
            let change = try history.confirmDraft(write)
            // Draft confirmation does not set completedSubmission. The capture is empty
            // on no-op retries and a previously published record cannot be overwritten.
            capture.publish(record: write.token, in: location)
            return change
        }
    }

    func write(_ path: String, source: String, expecting: String?, id: UUID = UUID()) throws {
        try withRecoveredVault { store in
            try publish(WriteSpec(path: path, source: source, expecting: expecting, id: id), store: store)
        }
    }

    private func publish(
        _ spec: WriteSpec, store: WorkspaceTextRecovery, observer: WorkspaceTextRecovery.ReplacementObserver? = nil,
        afterStage: @escaping @Sendable (WorkspaceTextWriteStage) throws -> Void = { _ in }
    ) throws {
        var writer = store
        // Check the journal's sample before publishing the intent. Recovery rechecks
        // the same sample under coordination before replacing the file.
        writer.afterStage = { stage in
            if stage == .prepared {
                try verifyVaultSource(root: store.root, path: spec.path, expected: spec.expecting)
            }
            try afterStage(stage)
        }
        let change = WorkspaceTextChange(path: spec.path, content: spec.source)
        try writer.publishPreservingDates([change], identifier: spec.id.uuidString, observer: observer)
        try verifyVaultSource(root: store.root, path: spec.path, expected: spec.source)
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
        let created = (record["createdAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1_000) }
        let modified = (record["modifiedAt"] as? Double).map { Date(timeIntervalSince1970: $0 / 1_000) }
        let textFile = !text.isEmpty || emptyTextFile(path)
        let hasDigest = textFile || (record["size"] as? Int) == 0
        return VaultFile(path: path, source: textFile ? text : nil,
                         modified: modified ?? created ?? Date(timeIntervalSince1970: 0), created: created,
                         textDigest: hasDigest ? record["contentDigest"] as? String : nil)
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
