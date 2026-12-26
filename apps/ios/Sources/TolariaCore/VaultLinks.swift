import Foundation

enum VaultLinkError: String, Error {
    case ambiguousVault = "deepLinks.error.ambiguousVault"
    case unknownVault = "deepLinks.error.unknownVault"
    case unavailableVault = "deepLinks.error.unavailableVault"
    case missingFile = "deepLinks.error.missingFile"

    var outcome: TelemetryEvent.Outcome {
        switch self {
        case .ambiguousVault: .ambiguousVault
        case .unknownVault: .unknownVault
        case .unavailableVault: .unavailableVault
        case .missingFile: .missingFile
        }
    }
}

extension Vault {
    var linkBase: String {
        let slug = ManagedVaults.slug(alias ?? label)
        return slug.isEmpty ? "workspace" : slug
    }
}

struct VaultLinks {
    private let vaults: [Vault]
    private let counts: [String: Int]

    init(_ vaults: [Vault]) {
        self.vaults = vaults
        counts = Dictionary(grouping: vaults, by: \.linkBase).mapValues(\.count)
    }

    func slug(for vault: Vault) -> String {
        let base = vault.linkBase
        guard counts[base, default: 0] > 1 else { return base }
        return base + "-" + suffix(vault.id)
    }

    func resolve(_ slug: String) throws -> Vault {
        let exact = vaults.filter { self.slug(for: $0) == slug }
        let matches = exact.isEmpty ? vaults.filter {
            $0.linkBase == slug || ManagedVaults.slug($0.label) == slug
        } : exact
        guard let match = matches.first else { throw VaultLinkError.unknownVault }
        guard matches.count == 1 else { throw VaultLinkError.ambiguousVault }
        return match
    }

    // mobileWorkspaceDeepLinkSlug supplies catalog IDs to deepLinks.ts, never
    // absolute paths. Catalog IDs are restricted to lowercase ASCII and hyphens.
    private func suffix(_ identifier: String) -> String {
        var hash: UInt32 = 0x811c9dc5
        for byte in identifier.utf8 {
            hash = (hash ^ UInt32(byte)) &* 0x01000193
        }
        return String(("000000" + String(hash, radix: 36)).suffix(6))
    }
}
