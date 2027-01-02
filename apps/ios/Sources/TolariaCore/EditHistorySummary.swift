import Foundation

/// A display-only projection. Skip note bytes, preference values and file
/// fingerprints. A missing or large plan keeps its original stack position.
struct EditHistorySummary: Sendable, Decodable {
    enum Kind: Sendable {
        case created, deleted, moved, renamed, imported, restored, properties, settings, modified, unknown
    }

    let kind: Kind
    let name: String?
    let count: Int

    private enum Key: CodingKey {
        case created, deleted, moved, edits, transfers, importProof, restoredCopyIdentity, trash
        case propertyPath, preferences
    }

    private struct Revision: Decodable { let path: String }
    private struct Trash: Decodable { let restore: Present? }
    private struct Present: Decodable {}
    private struct Transfer: Decodable {
        let source: Location
        let destination: Location
    }
    private enum Location: Decodable { case file(String), archive(UUID) }

    private init(_ kind: Kind, _ paths: [String] = []) {
        self.kind = kind
        count = paths.count
        name = paths.count == 1 ? paths.first : nil
    }

    static func read(_ id: UUID, in directory: URL, budget: inout Int) -> Self {
        do {
            guard budget > 0 else { return Self(.unknown) }
            let url = try workspaceFileURL(root: directory, path: id.uuidString + "/plan.json")
            guard let data = try LocalVersionFile.read(url, limit: min(budget, 1024 * 1024)) else {
                return Self(.unknown)
            }
            budget -= data.count
            return try JSONDecoder().decode(Self.self, from: data)
        } catch {
            return Self(.unknown)
        }
    }

    init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: Key.self)
        let created = try values.decode([String].self, forKey: .created)
        let deleted = try values.decode([String].self, forKey: .deleted)
        if values.contains(.importProof) { self.init(.imported, created); return }
        let trash = try values.decodeIfPresent(Trash.self, forKey: .trash)
        if values.contains(.restoredCopyIdentity) || trash?.restore != nil {
            self.init(.restored, created)
            return
        }
        let moves = try values.decode([String: String].self, forKey: .moved)
        if !moves.isEmpty {
            let transfers = try values.decode([Transfer].self, forKey: .transfers)
            self = Self.move(moves, transfers)
            return
        }
        if !deleted.isEmpty { self.init(.deleted, deleted); return }
        if !created.isEmpty { self.init(.created, created); return }
        self = try Self.revision(values)
    }

    private static func revision(_ values: KeyedDecodingContainer<Key>) throws -> Self {
        if let path = try values.decodeIfPresent(String.self, forKey: .propertyPath) {
            return Self(.properties, [path])
        }
        if values.contains(.preferences) { return Self(.settings) }
        let paths = try values.decode([Revision].self, forKey: .edits).map(\.path)
        return Self(paths.isEmpty ? .unknown : .modified, paths)
    }

    private static func move(_ moves: [String: String], _ transfers: [Transfer]) -> Self {
        let files = transfers.compactMap { transfer -> (String, String)? in
            guard case .file(let from) = transfer.source,
                  case .file(let destination) = transfer.destination else { return nil }
            return (from, destination)
        }
        guard files.count == 1, let (from, destination) = files.first else {
            return Self(.moved, files.isEmpty ? Array(moves.values) : files.map { $0.1 })
        }
        if (from as NSString).deletingLastPathComponent == (destination as NSString).deletingLastPathComponent {
            let prior = (from as NSString).lastPathComponent
            return Self(.renamed, [prior + " → " + (destination as NSString).lastPathComponent])
        }
        return Self(.moved, [destination])
    }
}
