import Foundation

/// Snapshot preparation can fail or finish after a vault switch. Keep the prior
/// device setting until its replacement can be installed in this workspace.
enum CollectionBases {
    static let key = "ff_obsidian_bases"

    @MainActor
    static func load<Snapshot>(
        _ enabled: Bool, defaults: UserDefaults = .standard, current: () -> Bool,
        read: (Bool) async throws -> Snapshot
    ) async throws -> Snapshot {
        let snapshot = try await read(enabled)
        try Task.checkCancellation()
        guard current() else { throw CancellationError() }
        defaults.set(enabled, forKey: key)
        return snapshot
    }
}
