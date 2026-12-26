import Foundation

/// A provider pass compares two folders. The on-screen collection can be
/// older than both if Files modified the app copy or a previous reload failed.
struct FolderIndex: Sendable {
    let notes: [Note]
    var folders: [String] = []
    var resources: [Resource] = []

    struct Resource: Sendable {
        let path: String
        let digest: String?

        func matches(_ value: String?) -> Bool {
            guard let value, value != "directory" else { return false }
            return digest == nil || digest == value
        }

        init?(_ file: VaultFile) {
            guard !file.path.lowercased().hasSuffix(".md") else { return nil }
            path = file.path
            digest = file.textDigest ?? file.source.map { textRecoveryDigest(Data($0.utf8)) }
        }
    }

    func matches(_ session: LinkedWorkspaceSession) throws -> Bool {
        let data = try Data(contentsOf: session.stateFile)
        let state = try JSONDecoder().decode(LinkedWorkspaceState.self, from: data)
        guard state.version == 1 else { throw LinkedWorkspaceError.invalidState }
        var entries = state.baseline
        guard notes.allSatisfy({ entries.removeValue(forKey: $0.path) == textRecoveryDigest(Data($0.source.utf8)) })
        else { return false }
        for path in folders where entries.removeValue(forKey: path) != "directory" { return false }
        guard resources.allSatisfy({ $0.matches(entries.removeValue(forKey: $0.path)) }) else { return false }
        return !entries.keys.contains(where: Self.indexed)
    }

    private static func indexed(_ path: String) -> Bool {
        if SavedView.supports(path) { return !(path as NSString).lastPathComponent.hasPrefix(".") }
        return !path.split(separator: "/").contains { $0.hasPrefix(".") }
    }
}
