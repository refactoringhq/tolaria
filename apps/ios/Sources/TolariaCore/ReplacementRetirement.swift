import Foundation

/// A released record can outlive Undo if a writer still holds one of its
/// inodes. Keep the remaining edits independently of any purged sibling.
struct ReplacementRetirement: Codable {
    let aborted: Bool
    var discarded: Set<UUID> = []
    var uptime = ProcessInfo.processInfo.systemUptime
}

extension ReplacementRecovery {
    static func release(_ record: URL, aborted: Bool, purging: Set<String> = []) throws {
        let marker = try ReplacementSlots.marker(in: record)
        let manager = FileManager.default
        guard manager.fileExists(atPath: marker.path) else { return try manager.removeItem(at: record) }
        let plan = try workspaceFileURL(root: record, path: "plan.json")
        guard manager.fileExists(atPath: plan.path) else {
            // An interrupted unlink can leave just the marker. Without the
            // plan, keep any unidentified payload and finish the purge.
            if try manager.contentsOfDirectory(atPath: record.path) == [marker.lastPathComponent] {
                try manager.removeItem(at: record)
            }
            return
        }
        guard let archive = try Self(record: record) else { throw WorkspaceTextRecoveryError.invalidRecord }
        try archive.retire(aborted: aborted, purging: purging)
    }

    /// The caller can permanently delete a specific note. Other members
    /// stay private until a reboot guarantees no prior handle is open.
    func retire(aborted: Bool, purging: Set<String>, restarted: Bool = false) throws {
        var receipt = slots.retirement ?? ReplacementRetirement(aborted: aborted)
        let initialCount = receipt.discarded.count
        for index in entries.indices where restarted || purging.contains(edits[index].path) {
            if try releasable(index, aborted: receipt.aborted) { receipt.discarded.insert(entries[index].id) }
        }
        try slots.directory.requireMatch(directory)
        if entries.allSatisfy({ receipt.discarded.contains($0.id) }) {
            try FileManager.default.removeItem(at: ReplacementSlots.marker(in: directory))
            try FileManager.default.removeItem(at: directory)
            return
        }
        if slots.retirement == nil || receipt.discarded.count != initialCount { try shrink(to: receipt) }
        try receipt.removeDiscarded(in: directory)
        if !restarted { try ReplacementExpiry.schedule(directory, after: receipt.uptime) }
    }

    private func releasable(_ index: Int, aborted: Bool) throws -> Bool {
        guard !stranded.contains(entries[index].id) else { return false }
        switch try content(at: index) {
        case .displaced: return false
        case .original: return !aborted
        case .revised: return true
        }
    }

    private func shrink(to receipt: ReplacementRetirement) throws {
        var plan = VaultOperationPlan()
        var kept = slots
        kept.entries.removeAll { receipt.discarded.contains($0.id) }
        kept.retirement = receipt
        plan.relocationRoot = vault
        plan.replacement = kept
        for index in entries.indices where !receipt.discarded.contains(entries[index].id) {
            plan.edits.append(edits[index])
        }
        // Publish the full remaining plan first. A crash before unlinking
        // old slots leaves an idempotent cleanup list for purge replay.
        let file = try workspaceFileURL(root: directory, path: "plan.json")
        try JSONEncoder().encode(plan).write(to: file, options: .atomic)
    }
}

private extension ReplacementRetirement {
    func removeDiscarded(in record: URL) throws {
        for id in discarded {
            let item = try workspaceFileURL(root: record, path: id.uuidString)
            if FileManager.default.fileExists(atPath: item.path) { try FileManager.default.removeItem(at: item) }
        }
    }
}
