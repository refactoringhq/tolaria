import Foundation

/// A React Native installation can record its hash prefix before the first
/// Swift launch. Never use an old URI or a stored root as a filesystem path.
struct ExpoSettingsOrigins {
    struct Location: Hashable {
        let id: String
        let names: ExpoNames
    }

    let current: [Location]
    let unreadable: Set<UInt32>?
    let reservedFiles: Set<String>
    private let shared: Set<String>
    private let historical: [String: [Location]]

    init(_ vaults: [Vault], in catalog: VaultCatalogFile) throws {
        let entries = try vaults.map { vault in
            Location(id: vault.id, names: try ExpoNames(home: catalog.home, root: vault.root))
        }
        let history = try? ExpoHome.scan(in: catalog)
        unreadable = history?.unreadable
        let previous = history?.locations ?? []
        let all = previous.union(entries)
        let candidates = all.flatMap { $0.names.candidates(from: $0.names.seed) }
        let counts = Dictionary(grouping: candidates, by: { $0 })
        reservedFiles = Set(counts.keys)
        shared = Set(counts.filter { $0.value.count > 1 }.keys)
        current = entries
        historical = Dictionary(grouping: previous.subtracting(entries), by: \.id)
    }

    func previous(for location: Location) -> [ExpoNames] {
        let matches = historical[location.id] ?? []
        return matches.map(\.names).filter { $0.relative == location.names.relative }
    }

    func permits(_ names: ExpoNames) -> Bool {
        shared.isDisjoint(with: names.candidates(from: names.seed))
    }
}

private struct ExpoHome: Codable {
    private struct Root: Codable {
        let id: String
        let relative: String

        var valid: Bool {
            let path = #"^Documents/(?:Tolaria Vault|Local Vaults/[a-z0-9-]{1,80})\z"#
            let local = relative.range(of: path, options: .regularExpression) != nil
            let identifier = id.range(of: #"^[a-z0-9-]{1,80}\z"#, options: .regularExpression)
            return identifier != nil && (local || relative == "Documents/Git Vaults/" + id)
        }
    }

    private static let directory = "list-settings-homes-v1"
    private let prefix: UInt32
    private let roots: [Root]

    struct History {
        var locations = Set<ExpoSettingsOrigins.Location>()
        var unreadable = Set<UInt32>()
    }

    static func scan(in catalog: VaultCatalogFile) throws -> History {
        let folder = try catalog.location(directory)
        let manager = FileManager.default
        var result = History()
        // A pending write can outlive its destination folder. Check the
        // journal first so a missing directory cannot hide a recoverable file.
        try managedWorkspaceText(folder.absoluteString, home: catalog.home).recover()
        guard manager.fileExists(atPath: folder.path) else { return result }
        let files = try manager.contentsOfDirectory(atPath: folder.path)
        for name in files {
            guard let seed = UInt32(name.dropLast(5)), name == String(seed) + ".json" else { continue }
            do {
                result.locations.formUnion(try read(name, in: catalog).locations)
            } catch {
                // A damaged record can exclude a candidate, never authorize one.
                result.unreadable.insert(seed)
            }
        }
        return result
    }

    private var locations: [ExpoSettingsOrigins.Location] {
        roots.map { root in
            ExpoSettingsOrigins.Location(id: root.id, names: ExpoNames(relative: root.relative, seed: prefix))
        }
    }

    private static func read(_ name: String, in catalog: VaultCatalogFile) throws -> Self {
        let url = try catalog.location(directory + "/" + name)
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true, let size = values.fileSize, size <= 1_048_576 else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let data = try Data(contentsOf: url)
        let home = try JSONDecoder().decode(Self.self, from: data)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        guard name == String(home.prefix) + ".json", home.valid, try encoder.encode(home) == data else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return home
    }

    private var valid: Bool {
        Set(roots.map(\.id)).count == roots.count && Set(roots.map(\.relative)).count == roots.count
            && roots.allSatisfy(\.valid)
    }
}

// Save the hash state at the home boundary, never an old container URL.
// Replaying the relative suffix checks that the prior filename belongs to this path.
struct ExpoNames: Hashable {
    let relative: String
    let seed: UInt32
    let suffix: String

    init(home: URL, root: URL) throws {
        let relative = try managedWorkspaceRelativePath(root.absoluteString, home: home)
        _ = try workspaceFileURL(root: home, path: relative)
        let uri = root.absoluteString
        let bare = uri.hasSuffix("/") ? String(uri.dropLast()) : uri
        let suffix = Self.encoded(relative)
        guard bare.hasSuffix(suffix) else { throw WorkspaceFileError.invalidPath }
        self.init(relative: relative, seed: Self.hash(String(bare.dropLast(suffix.count))))
    }

    init(relative: String, seed: UInt32) {
        self.relative = relative
        self.seed = seed
        suffix = Self.encoded(relative)
    }

    private static func encoded(_ relative: String) -> String {
        let encoded = URL(fileURLWithPath: "/" + relative, isDirectory: false).absoluteString
        return String(encoded.dropFirst("file:///".count))
    }

    static func hash(_ text: String, from seed: UInt32 = 2_166_136_261) -> UInt32 {
        text.utf16.reduce(seed) { ($0 ^ UInt32($1)) &* 16_777_619 }
    }

    static func filename(_ hash: UInt32) -> String {
        "vault-" + String(hash, radix: 36) + ".json"
    }

    func candidates(from prefix: UInt32) -> [String] {
        let bare = Self.hash(suffix, from: prefix)
        return [Self.filename(Self.hash("/", from: bare)), Self.filename(bare)]
    }
}
