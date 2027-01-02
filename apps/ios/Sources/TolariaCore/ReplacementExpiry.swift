import Foundation

/// A monotonic clock cannot decrease within one boot, even if the user
/// changes time zones or the wall clock. Missing proof only delays cleanup.
enum ReplacementExpiry {
    private static let prefix = "retired-"
    private static let retained = "retained-"

    static func schedule(_ record: URL, after uptime: TimeInterval) throws {
        let ticket = try workspaceFileURL(root: record.deletingLastPathComponent(),
                                          path: prefix + record.lastPathComponent)
        try JSONEncoder().encode(uptime).write(to: ticket, options: .atomic)
    }

    static func cleanLater(root: URL, home: URL) {
        Task.detached(priority: .background) {
            do {
                let directory = try VaultOperationHistory.location(root: root, home: home)
                try sweep(root: root, directory: directory) { ProcessInfo.processInfo.systemUptime }
            } catch {
                // Leave private files in place for the next successful open.
                return
            }
        }
    }

    static func sweep(root: URL, directory: URL, uptime: () -> TimeInterval) throws {
        let manager = FileManager.default
        guard manager.fileExists(atPath: directory.path) else { return }
        let names = try manager.contentsOfDirectory(atPath: directory.path)
        try recoverMissingTickets(Set(names), root: root, directory: directory)
        for name in names where name.hasPrefix(prefix) {
            try Task.checkCancellation()
            guard let id = UUID(uuidString: String(name.dropFirst(prefix.count))) else { continue }
            // One record per lock. An unreadable record must never stop opening the vault.
            try? workspaceMutationLock.withLock {
                try inspect(id, root: root, directory: directory, clock: uptime)
            }
        }
    }

    /// The history index may have committed just before the process stopped.
    /// The private marker is a durable intent until a ticket is published.
    private static func recoverMissingTickets(_ names: Set<String>, root: URL, directory: URL) throws {
        let initial = try history(in: directory)
        let active = Set(initial.undo + initial.redo).union(initial.trash?.records ?? [])
        for name in names where !names.contains(prefix + name) && !names.contains(retained + name) {
            try Task.checkCancellation()
            guard let id = UUID(uuidString: name), !active.contains(id) else { continue }
            try? workspaceMutationLock.withLock {
                let record = try workspaceFileURL(root: directory, path: name)
                let complete = try workspaceFileURL(root: directory, path: retained + name)
                guard !FileManager.default.fileExists(atPath: complete.path),
                      FileManager.default.fileExists(atPath: try ReplacementSlots.marker(in: record).path),
                      try released(id, directory: directory),
                      let archive = try ReplacementRecovery(record: record) else { return }
                try archive.vault.requireMatch(root)
                try archive.retire(aborted: !archive.stranded.isEmpty, purging: [])
            }
        }
    }

    private static func history(in directory: URL) throws -> VaultHistoryState {
        try VaultHistoryState.read(from: workspaceFileURL(root: directory, path: "history.json"))
    }

    private static func released(_ id: UUID, directory: URL) throws -> Bool {
        let state = try history(in: directory)
        return state.pending == nil && state.purge == nil && state.draft == nil
            && !state.undo.contains(id) && !state.redo.contains(id) && state.trash?.records.contains(id) != true
    }

    private static func inspect(_ id: UUID, root: URL, directory: URL, clock: () -> TimeInterval) throws {
        let record = try workspaceFileURL(root: directory, path: id.uuidString)
        let ticket = try workspaceFileURL(root: directory, path: prefix + id.uuidString)
        guard let data = try LocalVersionFile.read(ticket, limit: 128) else { return }
        let last = try JSONDecoder().decode(TimeInterval.self, from: data)
        // Observe the clock inside the lock after the ticket. An older
        // sample could mistake a concurrent retirement for a reboot.
        let uptime = clock()
        if uptime >= last {
            if uptime > last + 3600 { try schedule(record, after: uptime) }
            return
        }
        guard try released(id, directory: directory),
              let archive = try ReplacementRecovery(record: record), let retired = archive.slots.retirement,
              retired.uptime <= last else { return }
        try archive.vault.requireMatch(root)
        try archive.retire(aborted: retired.aborted, purging: [], restarted: true)
        // Preserve the receipt for conflicts that survived the reboot.
        // Subsequent opens can skip them without loading their plans.
        if FileManager.default.fileExists(atPath: record.path) {
            let complete = try workspaceFileURL(root: directory, path: retained + id.uuidString)
            try FileManager.default.moveItem(at: ticket, to: complete)
        } else {
            try FileManager.default.removeItem(at: ticket)
        }
    }
}
