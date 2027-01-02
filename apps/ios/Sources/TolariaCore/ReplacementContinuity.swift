import Foundation

/// A slot can outlive a whole cache of batch edits. Keep one fingerprint per
/// active slot or observed batch member, never a list of all its writes.
/// This lives in the same atomic history write as the witnessed replacement.
struct ReplacementContinuity: Codable {
    private typealias Bindings = [String: String]
    private var records = [UUID: Bindings]()

    init() {}

    /// On the first repeat of an older index, seed only from verified plans
    /// and existing Undo evidence. Live bytes alone cannot repair a lost proof.
    init(restoring state: VaultHistoryState, directory: URL, root: URL) {
        for record in state.undo + state.redo {
            guard let archive = Self.archive(record, directory: directory, root: root) else { continue }
            let undone = state.redo.contains(record)
            let slots = archive.observedSlots(using: state.continuity, undone: undone)
            register(slots, edits: archive.edits, for: record, undo: undone)
        }
    }

    private static func archive(_ record: UUID, directory: URL, root: URL) -> ReplacementRecovery? {
        guard let folder = try? workspaceFileURL(root: directory, path: record.uuidString),
              let marker = try? ReplacementSlots.marker(in: folder),
              FileManager.default.fileExists(atPath: marker.path),
              let archive = try? ReplacementRecovery(record: folder),
              (try? archive.vault.requireMatch(root)) != nil else { return nil }
        return archive
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        guard let decoded = try? container.decode([UUID: Bindings].self),
              decoded.count <= 100, decoded.values.allSatisfy(Self.valid) else { return }
        records = decoded
    }

    private static func valid(_ bindings: Bindings) -> Bool {
        guard bindings.count <= 100 else { return false }
        return bindings.allSatisfy { key, value in
            key.utf8.count == 64 && (value.isEmpty || value.utf8.count == 64)
        }
    }

    func encode(to encoder: Encoder) throws {
        var box = encoder.singleValueContainer()
        try box.encode(records)
    }

    mutating func retain(_ active: Set<UUID>) {
        records = records.filter { active.contains($0.key) }
    }

    mutating func register(_ slots: ReplacementSlots, edits: [VaultRevision], for record: UUID, undo: Bool) {
        guard slots.entries.count == edits.count, (1...100).contains(slots.entries.count) else { return }
        var entries = Bindings()
        for (slot, edit) in zip(slots.entries, edits) {
            let pair = slot.live(undo: undo)
            let key = pair.anchor.undoKey(at: edit.path)
            entries[key] = pair.anchor == pair.current ? "" : pair.current.undoKey(at: edit.path)
        }
        records[record] = entries
    }

    mutating func register(_ bindings: [String: LocalVersionProof], for record: UUID) {
        guard !records.isEmpty, (1...100).contains(bindings.count) else { return }
        var entries = Bindings()
        for (path, pair) in bindings {
            entries[pair.before.undoKey(at: path)] = pair.after.undoKey(at: path)
        }
        records[record] = entries
    }

    mutating func registerBatch(_ engine: VaultPlanExecutor) {
        guard !records.isEmpty, let record = engine.submission, engine.plan.replacement == nil,
              let batch = LocalUndoBatch(engine) else { return }
        var entries = Bindings()
        for (path, identity) in batch.appliedMembers {
            entries[identity.undoKey(at: path)] = ""
        }
        if !entries.isEmpty { records[record] = entries }
    }

    /// Carry a binding only if the exact witnessed file reached the new path.
    /// The original slot key stays fixed for the eventual Undo.
    mutating func relocate(_ plan: VaultOperationPlan, undo: Bool, root: URL) {
        guard !records.isEmpty, !plan.moved.isEmpty else { return }
        var tracked = Set(records.values.flatMap { entries in entries.map { $1.isEmpty ? $0 : $1 } })
        var changes = Bindings()
        for (oldPath, path) in plan.moved {
            guard let move = movedKeys(from: oldPath, to: path, undo: undo, root: root),
                  tracked.remove(move.previous) != nil else { continue }
            changes[move.previous] = move.current
            if tracked.isEmpty { break }
        }
        redirect(changes)
    }

    private func movedKeys(
        from oldPath: String, to path: String, undo: Bool, root: URL
    ) -> (previous: String, current: String)? {
        let source = undo ? path : oldPath
        let destination = undo ? oldPath : path
        guard let file = try? workspaceFileURL(root: root, path: destination),
              let identity = LocalVersionIdentity(file) else { return nil }
        return (identity.undoKey(at: source), identity.undoKey(at: destination))
    }

    private mutating func redirect(_ changes: Bindings) {
        guard !changes.isEmpty else { return }
        for (record, entries) in records {
            for (key, value) in entries {
                if let moved = changes[value.isEmpty ? key : value] { records[record]?[key] = moved }
            }
        }
    }

    /// A replay can temporarily cover a relocated identity produced by a prior
    /// Undo. Remember its immutable source in a separate namespace. It cannot
    /// match a live file until the inverse write is itself witnessed.
    mutating func cover(_ source: LocalVersionIdentity, at path: String, observed: LocalVersionIdentity) {
        guard source != observed else { return }
        redirect([observed.undoKey(at: path): covered(source.undoKey(at: path))])
    }

    private func covered(_ key: String) -> String {
        textRecoveryDigest(Data(("covered:" + key).utf8))
    }

    /// The caller already verified the exact preimage against its own immutable
    /// batch or draft proof. Never take the identity from an unobserved write.
    mutating func observe(target: LocalVersionIdentity, at path: String, after: LocalVersionIdentity) {
        guard !records.isEmpty else { return }
        let prior = target.undoKey(at: path)
        let next = after.undoKey(at: path)
        let hidden = covered(prior)
        for (record, entries) in records {
            let key = entries[prior] != nil ? prior : entries.first { $0.value == prior || $0.value == hidden }?.key
            if let key { records[record]?[key] = next }
        }
    }

    func matches(_ original: LocalVersionIdentity, at path: String, observed: LocalVersionIdentity) -> Bool {
        guard !records.isEmpty else { return false }
        let key = original.undoKey(at: path)
        let value = observed.undoKey(at: path)
        return records.values.contains { $0[key] == value }
    }

    func evidence(for request: VaultPendingAction, root: URL) -> Evidence? {
        guard request.direction != .submit, let bindings = records[request.record] else { return nil }
        return Evidence(root: root, bindings: bindings)
    }

    struct Evidence {
        let root: URL
        let bindings: [String: String]

        func current(_ original: LocalVersionIdentity, at path: String) -> LocalVersionIdentity? {
            guard let expected = bindings[original.undoKey(at: path)], !expected.isEmpty,
                  let file = try? workspaceFileURL(root: root, path: path),
                  let live = LocalVersionIdentity(file), live.undoKey(at: path) == expected else { return nil }
            return live
        }
    }
}

private extension ReplacementRecovery {
    func observedSlots(using prior: LocalUndoContinuity?, undone: Bool) -> ReplacementSlots {
        guard let prior else { return slots }
        var copy = slots
        for index in entries.indices {
            copy.entries[index].bind(prior, undo: !undone, path: edits[index].path, witness: nil)
        }
        return copy
    }
}

extension VaultHistoryState {
    mutating func prepareProofs(directory: URL, root: URL) -> ReplacementContinuity? {
        if replacementProofs == nil {
            replacementProofs = ReplacementContinuity(restoring: self, directory: directory, root: root)
        }
        return replacementProofs
    }

    mutating func record(_ update: LocalUndoContinuity) {
        continuity = update
        replacementProofs = update.replacements
    }

    mutating func recordTransfers(_ plan: VaultOperationPlan, using engine: VaultPlanExecutor) {
        let root = engine.store.root
        continuity?.relocate(plan, undo: engine.undo, root: root)
        replacementProofs?.relocate(plan, undo: engine.undo, root: root)
        replacementProofs?.registerBatch(engine)
    }

    mutating func trackReplacements(_ request: VaultPendingAction, plan: VaultOperationPlan) {
        replacementProofs?.retain(Set(undo + redo))
        guard let slots = plan.replacement else { return }
        replacementProofs?.register(slots, edits: plan.edits, for: request.record, undo: request.direction == .undo)
    }
}

private extension LocalVersionIdentity {
    /// Include the exact path bytes, both timestamps and the full filesystem identity.
    func undoKey(at path: String) -> String {
        let birth = created.timeIntervalSinceReferenceDate.bitPattern
        let change = modified.timeIntervalSinceReferenceDate.bitPattern
        return textRecoveryDigest(Data("\(device):\(number):\(birth):\(change):\(path)".utf8))
    }
}
