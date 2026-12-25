import Foundation

struct VaultOpening {
    let disk: VaultDisk
    let snapshot: VaultSnapshot
    let operations: VaultOperations
    let change: VaultChange
    let linked: Bool

    static func prepare(_ vault: Vault, replacing prior: Vault?, home: URL) async throws -> VaultOpening {
        do {
            let operations = VaultOperations(root: vault.root, home: home, alias: vault.alias)
            let change = try await operations.recover()
            let disk = VaultDisk(root: vault.root, home: home)
            let snapshot = try await disk.snapshot()
            let linked = try LinkedWorkspaceStore(home: home).session(vault.root.absoluteString).isLinked
            return VaultOpening(disk: disk, snapshot: snapshot, operations: operations, change: change, linked: linked)
        } catch {
            try restoreSelection(home: home, ifCurrent: vault, prior: prior)
            throw error
        }
    }

    private static func restoreSelection(home: URL, ifCurrent vault: Vault, prior: Vault?) throws {
        let config = VaultCatalogFile(home: home)
        try workspaceMutationLock.withLock {
            guard var catalog = try config.read() else { return }
            let library = try catalog.library(home: home)
            guard library.active?.id == vault.id else { return }
            catalog.activeId = nil
            catalog.activeLocalId = nil
            if let previous = library.vaults.first(where: { $0.id == prior?.id }) { catalog.activate(previous) }
            try config.publish(catalog)
        }
    }
}
