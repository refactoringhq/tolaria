import Foundation

/// A batch can be rolled back while it is still moving files. After text
/// publication begins the ordinary text journal owns recovery instead.
struct BatchMoveRollback: Codable {
    struct Collision: Error {}

    let identifier: UUID
    let originals: [LocalVersionIdentity]

    /// Keep the per-file proof out of the cursor, which is rewritten at each
    /// step. A Redo gets fresh identities because Undo can replace files.
    static func prepare(_ engine: VaultPlanExecutor, for request: VaultPendingAction) throws {
        guard engine.plan.batchRoot != nil else { return }
        let identities = try engine.plan.transfers.indices.map { index in
            let source = try engine.batchTransfer(at: index).source
            guard let identity = LocalVersionIdentity(source) else { throw WorkspaceFileError.externalChange }
            return identity
        }
        let proof = Self(identifier: request.identifier, originals: identities)
        try JSONEncoder().encode(proof).write(to: location(engine), options: .atomic)
    }

    static func collision(_ request: VaultPendingAction, engine: VaultPlanExecutor) throws -> Bool {
        guard engine.plan.batchRoot != nil,
              engine.plan.transfers.indices.contains(request.step) else { return false }
        let proof = try load(request, engine: engine)
        let item = try proof.item(request.step, engine: engine)
        return try FileManager.default.fileExists(atPath: item.moved.path) && item.unchanged(at: item.original)
    }

    static func reverse(
        _ request: VaultPendingAction, engine: VaultPlanExecutor, afterStep: (Int) throws -> Void
    ) throws {
        let proof = try load(request, engine: engine)
        let steps = (0..<request.step).reversed()
        // Check the whole prefix before touching any path. Repeat each check
        // under coordination so an intervening replacement cannot be taken.
        for index in steps { _ = try proof.item(index, engine: engine).requiresReturn() }
        for index in steps {
            let item = try proof.item(index, engine: engine)
            guard try item.requiresReturn() else { continue }
            try coordinateWorkspaceRelocation(item.moved, item.original) {
                let checked = try proof.item(index, engine: engine)
                guard try checked.requiresReturn() else { return }
                try relocateWorkspaceEntry(checked.moved, checked.original)
            }
            try afterStep(index)
        }
        try engine.plan.requireBatchRoot(engine.store.root)
    }

    private static func location(_ engine: VaultPlanExecutor) throws -> URL {
        try workspaceFileURL(root: engine.record, path: "batch-transfers.json")
    }

    private static func load(_ request: VaultPendingAction, engine: VaultPlanExecutor) throws -> Self {
        guard engine.plan.batchRoot != nil,
              engine.plan.transfers.indices.contains(request.step) else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        let proof = try JSONDecoder().decode(Self.self, from: Data(contentsOf: location(engine)))
        guard proof.identifier == request.identifier, proof.originals.count == engine.plan.transfers.count else {
            throw WorkspaceTextRecoveryError.invalidRecord
        }
        return proof
    }

    private func item(_ index: Int, engine: VaultPlanExecutor) throws -> Item {
        try engine.plan.requireBatchRoot(engine.store.root)
        let transfer = try engine.batchTransfer(at: index)
        return Item(original: transfer.source, moved: transfer.destination,
                    identity: originals[index], fingerprint: transfer.fingerprint)
    }

    private struct Item {
        let original: URL
        let moved: URL
        let identity: LocalVersionIdentity
        let fingerprint: WorkspaceEntryFingerprint

        func unchanged(at file: URL) throws -> Bool {
            guard matchesIdentity(file) else { return false }
            return try workspaceEntryFingerprint(file) == fingerprint && matchesIdentity(file)
        }

        private func matchesIdentity(_ file: URL) -> Bool {
            #if canImport(Darwin)
            return LocalVersionIdentity(file) == identity
            #else
            // Linux Foundation exposes ctime as creationDate. A rename changes ctime.
            guard let actual = LocalVersionIdentity(file) else { return false }
            return actual.device == identity.device && actual.number == identity.number &&
                actual.modified == identity.modified
            #endif
        }

        func requiresReturn() throws -> Bool {
            if try unchanged(at: original) { return false }
            guard !FileManager.default.fileExists(atPath: original.path), try unchanged(at: moved) else {
                throw WorkspaceFileError.externalChange
            }
            return true
        }
    }
}
