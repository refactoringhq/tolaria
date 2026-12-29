import Foundation

struct MobileSettings: Codable, Equatable, Sendable {
    enum Theme: String, Codable { case system, light, dark }
    enum Channel: String, Codable { case stable, alpha }

    var autoGit = false
    var autoRename = true
    var analytics = false
    var crashReporting = false
    var theme = Theme.system
    var updateChannel = Channel.stable
    var uiScale = 1.2

    init() {}

    init(from decoder: Decoder) throws {
        let data = try decoder.container(keyedBy: CodingKeys.self)
        autoRename = try data.decodeIfPresent(Bool.self, forKey: .autoRename) ?? true
        autoGit = try data.contains(.autoGit) ? data.decode(Bool.self, forKey: .autoGit) : false
        analytics = try data.contains(.analytics) ? data.decode(Bool.self, forKey: .analytics) : false
        crashReporting = try data.contains(.crashReporting) ? data.decode(Bool.self, forKey: .crashReporting) : false
        theme = try data.contains(.theme) ? data.decode(Theme.self, forKey: .theme) : .system
        updateChannel = try data.contains(.updateChannel) ? data.decode(Channel.self, forKey: .updateChannel) : .stable
        let scale = try data.contains(.uiScale) ? data.decode(Double.self, forKey: .uiScale) : 1.2
        guard [1, 1.1, 1.2].contains(scale) else { throw CocoaError(.fileReadCorruptFile) }
    }
}

actor MobilePreferences {
    private let settings: MobileConfigFile<MobileSettings>
    private let history: MobileConfigFile<[String: SyncRecord]>

    init(home: URL) {
        let catalog = VaultCatalogFile(home: home)
        settings = MobileConfigFile(config: catalog, name: "settings.json")
        history = MobileConfigFile(config: catalog, name: "sync-history.json") { records in
            let pattern = #"^[a-z0-9-]{1,80}\z"#
            guard records.keys.allSatisfy({ $0.range(of: pattern, options: .regularExpression) != nil }) else {
                throw CocoaError(.fileReadCorruptFile)
            }
        }
    }

    func readSettings() throws -> MobileSettings {
        try settings.read { recovered in
            var conservative = MobileSettings()
            conservative.theme = recovered.theme
            conservative.autoRename = recovered.autoRename
            return conservative
        } ?? MobileSettings()
    }
    func writeSettings(_ value: MobileSettings) throws { try settings.write(value) }
    func readHistory() throws -> [String: SyncRecord] { try history.read() ?? [:] }
    func writeHistory(_ value: [String: SyncRecord]) throws { try history.write(value, backup: .current) }

    func pendingRemovals() throws -> [String] {
        try CheckoutCleanup(config: history.config).pendingRemovals()
    }

    func acknowledgeRemoval(_ id: String) throws {
        try CheckoutCleanup(config: history.config).acknowledgeRemoval(id)
    }

    /// Check both copies before Git can change ignore rules. Old installations
    /// may still have the previous revision as their only recovery copy.
    func verifyHistory(_ expected: [String: SyncRecord]) throws {
        try history.verifyBackup { saved in
            let records = saved ?? [:]
            guard records.count == expected.count,
                  expected.allSatisfy({ $0.value.restores(as: records[$0.key]) }) else {
                throw WorkspaceFileError.externalChange
            }
        }
    }
}

struct MobileConfigFile<Value: Codable> {
    let config: VaultCatalogFile
    let name: String
    var validate: (Value) throws -> Void = { _ in }

    func read(onFallback: (Value) -> Value = { $0 }) throws -> Value? {
        guard let source = try readBytes() else { return nil }
        let value = try decode(source.bytes)
        return source.fallback ? onFallback(value) : value
    }

    private func readBytes() throws -> (bytes: Data, fallback: Bool)? {
        var failure: Error?
        for suffix in ["", ".backup", ".pending"] {
            let location = try config.location(name + suffix)
            do {
                let bytes = try Data(contentsOf: location)
                _ = try decode(bytes)
                return (bytes, !suffix.isEmpty)
            } catch CocoaError.fileReadNoSuchFile {
                continue
            } catch {
                failure = error
            }
        }
        if let failure { throw failure }
        return nil
    }

    enum Backup { case previous, current }

    func write(_ value: Value, backup policy: Backup = .previous) throws {
        let prior = try readBytes()?.bytes
        let file = try config.location(name)
        let backup = try config.location(name + ".backup")
        let pending = try config.location(name + ".pending")
        let encoded = try JSONEncoder().encode(value)
        _ = try decode(encoded)
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        if policy == .previous { try prior?.write(to: backup, options: .atomic) }
        try encoded.write(to: pending, options: .atomic)
        guard try Data(contentsOf: pending) == encoded else { throw WorkspaceFileError.externalChange }
        switch policy {
        case .previous:
            try encoded.write(to: file, options: .atomic)
        case .current:
            try mirror(encoded, to: file)
            try mirror(encoded, to: backup)
        }
        try FileManager.default.removeItem(at: pending)
    }

    func verifyBackup(matching check: (Value?) throws -> Void) throws {
        let saved = try readBytes()
        try check(try saved.map { try decode($0.bytes) })
        guard let saved else { return }
        let primary = try config.location(name)
        if saved.fallback {
            try mirror(saved.bytes, to: primary, repairing: true)
        } else if try Data(contentsOf: primary) != saved.bytes {
            throw WorkspaceFileError.externalChange
        }
        try mirror(saved.bytes, to: config.location(name + ".backup"))
    }

    private func mirror(_ bytes: Data, to file: URL, repairing: Bool = false) throws {
        do {
            let current = try Data(contentsOf: file)
            if current == bytes { return }
            // A valid primary may have reappeared while the fallback was being checked.
            if repairing, (try? decode(current)) != nil { throw WorkspaceFileError.externalChange }
        } catch CocoaError.fileReadNoSuchFile {
            // Create a missing copy. Other read failures must not replace unknown data.
        }
        try bytes.write(to: file, options: .atomic)
        guard try Data(contentsOf: file) == bytes else { throw WorkspaceFileError.externalChange }
    }

    private func decode(_ data: Data) throws -> Value {
        let value = try JSONDecoder().decode(Value.self, from: data)
        try validate(value)
        return value
    }
}
