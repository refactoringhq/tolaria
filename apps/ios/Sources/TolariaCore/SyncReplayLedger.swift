import Foundation

/// Held beside the vault's private undo history, so a second interruption cannot
/// lose paths after recovery consumes the original text or entry journal.
struct SyncReplayLedger: Sendable {
    let vault: Vault
    let home: URL

    struct Receipt: Sendable {
        let ledger: SyncReplayLedger
        let generation: UUID
        let paths: Set<String>

        func acknowledge() throws {
            try workspaceMutationLock.withLock {
                let file = try ledger.location()
                guard try ledger.read(file)?.generation == generation else { return }
                try FileManager.default.removeItem(at: file)
            }
        }
    }

    private struct Record: Codable {
        let vaultID: String
        let generation: UUID
        let paths: Set<String>
    }

    /// The caller holds workspaceMutationLock through the corresponding recovery.
    func prepare(_ pending: Set<String>) throws -> Receipt? {
        let file = try location()
        let current = try read(file)
        let additions = pending.filter(Self.valid)
        guard !additions.isEmpty else { return current }
        let paths = additions.union(current?.paths ?? [])
        let record = Record(vaultID: vault.id, generation: UUID(), paths: paths)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(record).write(to: file, options: .atomic)
        return Receipt(ledger: self, generation: record.generation, paths: paths)
    }

    private func location() throws -> URL {
        let directory = try VaultOperationHistory.location(root: vault.root, home: home)
        return try workspaceFileURL(root: directory, path: "sync-replay.json")
    }

    private static func valid(_ path: String) -> Bool {
        // SyncRecord.mark filters names unsupported by the legacy schema but still
        // marks the vault pending. Retain the original spelling until that point.
        guard !path.isEmpty, !path.contains("\\"), !path.contains("\0") else { return false }
        let components = path.split(separator: "/", omittingEmptySubsequences: false)
        return components.allSatisfy { !["", ".", "..", ".git"].contains($0.lowercased()) }
    }

    private func read(_ file: URL) throws -> Receipt? {
        do {
            let record = try JSONDecoder().decode(Record.self, from: Data(contentsOf: file))
            guard record.vaultID == vault.id, !record.paths.isEmpty, record.paths.allSatisfy(Self.valid) else {
                throw WorkspaceFileError.externalChange
            }
            return Receipt(ledger: self, generation: record.generation, paths: record.paths)
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }
}

extension MobilePreferences {
    func writeHistory(
        _ records: [String: SyncRecord], acknowledging receipts: [String: SyncReplayLedger.Receipt]
    ) throws {
        try writeHistory(records)
        for receipt in receipts.values { try receipt.acknowledge() }
    }
}
