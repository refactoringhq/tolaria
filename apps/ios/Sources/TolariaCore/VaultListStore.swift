import Foundation

struct PreferenceRevision: Codable {
    let origin: String
    let before: Data?
    let after: Data

    init(_ prior: VaultListPreferences, _ updated: VaultListPreferences) throws {
        guard let name = prior.origin, updated.origin == name, let bytes = updated.bytes else {
            throw WorkspaceFileError.externalChange
        }
        origin = name
        before = prior.bytes
        after = bytes
    }
}

/// Per-vault mobile settings live in Documents, outside the user's vault and Git history.
struct VaultListStore: Sendable {
    let home: URL
    let root: URL

    // Expo hashes UTF-16 code units using Math.imul, including the directory's trailing slash.
    static func filename(_ uri: String) -> String {
        ExpoNames.filename(ExpoNames.hash(uri))
    }

    /// Keep a link to Expo settings for unopened vaults before iOS changes the
    /// container URL. Only unambiguous files from this installation qualify.
    static func registerExisting(_ vaults: [Vault], home: URL) {
        let catalog = VaultCatalogFile(home: home)
        guard let bindings = try? SettingsBindings.load(catalog),
              let entries = try? vaults.map({ try ExpoNames(home: home, root: $0.root) }) else { return }
        let ambiguous = ExpoNames.sharedFilenames(entries)
        for names in entries where bindings.records[names.relative] == nil {
            guard ambiguous.isDisjoint(with: names.candidates(from: names.seed)) else { continue }
            // Remember ownership even if this vault needs a repair. Parsing and
            // copying the file must wait until the user actually opens the vault.
            try? names.register(in: catalog)
        }
    }

    func read() throws -> VaultListPreferences {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let current = try document()
        try current.connect()
        return current.preferences
    }

    @discardableResult
    func save(_ draft: PrimaryListDraft, replacing previous: VaultListPreferences) throws -> VaultListPreferences {
        try write(replacing: previous) { try previous.applying(draft) }
    }

    func save(
        defaultNoteWidth width: NoteWidth, replacing previous: VaultListPreferences
    ) throws -> VaultListPreferences {
        try write(replacing: previous) { try previous.applying(defaultNoteWidth: width) }
    }

    func write(
        replacing previous: VaultListPreferences, update: () throws -> VaultListPreferences
    ) throws -> VaultListPreferences {
        workspaceMutationLock.lock()
        defer { workspaceMutationLock.unlock() }
        let current = try document()
        guard current.preferences.bytes == previous.bytes, current.preferences.origin == previous.origin else {
            throw WorkspaceFileError.externalChange
        }
        let updated = try update()
        guard updated.origin == previous.origin else { throw WorkspaceFileError.externalChange }
        try current.connect()
        guard updated.bytes != previous.bytes else { return previous }
        guard let bytes = updated.bytes else { throw CocoaError(.fileWriteUnknown) }
        try current.write(bytes)
        return updated
    }

    /// Called only from the serialized operation journal under workspaceMutationLock.
    func applyLocked(_ edit: PreferenceRevision, undo: Bool, execute: Bool) throws {
        let current = try document()
        let expected = undo ? edit.after : edit.before
        let target = undo ? edit.before : edit.after
        guard current.preferences.origin == edit.origin else { throw WorkspaceFileError.externalChange }
        if execute, current.preferences.bytes == target {
            try current.connect()
            return
        }
        guard current.preferences.bytes == expected else { throw WorkspaceFileError.externalChange }
        _ = try Self.parse(target)
        guard execute else { return }
        try current.connect()
        if let target {
            try current.write(target)
        } else {
            try document().remove()
        }
    }

    private func document() throws -> SettingsDocument {
        let names = try ExpoNames(home: home, root: root)
        let catalog = VaultCatalogFile(home: home)
        let shared = try ExpoNames.sharedFilenames(in: catalog)
        guard shared.isDisjoint(with: names.candidates(from: names.seed)) else {
            throw WorkspaceFileError.externalChange
        }
        let bindings = try SettingsBindings.load(catalog)
        let recorded = try bindings.lookup(names)
        let current = try names.settingsFile(in: catalog, prefix: names.seed)
        let bytes = try names.resolve(current, recorded: recorded, in: catalog)
        var preferences = try Self.parse(bytes)
        preferences.origin = names.relative
        return SettingsDocument(
            names: names, bindings: bindings, target: current.file,
            missing: current.bytes == nil, preferences: preferences
        )
    }

    private static func parse(_ bytes: Data?) throws -> VaultListPreferences {
        guard let bytes else { return VaultListPreferences() }
        guard let source = String(data: bytes, encoding: .utf8) else { throw CocoaError(.fileReadCorruptFile) }
        return try VaultListPreferences(source: source)
    }
}

// Save the hash state at the home boundary, never an old container URL.
// Replaying the relative suffix checks that the prior filename belongs to this path.
private struct ExpoNames {
    let relative: String
    let seed: UInt32
    let suffix: String

    init(home: URL, root: URL) throws {
        relative = try managedWorkspaceRelativePath(root.absoluteString, home: home)
        _ = try workspaceFileURL(root: home, path: relative)
        let uri = root.absoluteString
        let bare = uri.hasSuffix("/") ? String(uri.dropLast()) : uri
        let encoded = URL(fileURLWithPath: "/" + relative, isDirectory: false).absoluteString
        suffix = String(encoded.dropFirst("file:///".count))
        guard bare.hasSuffix(suffix) else { throw WorkspaceFileError.invalidPath }
        seed = Self.hash(String(bare.dropLast(suffix.count)))
    }

    static func sharedFilenames(in catalog: VaultCatalogFile) throws -> Set<String> {
        let vaults = try catalog.read()?.library(home: catalog.home).vaults ?? []
        guard vaults.count > 1 else { return [] }
        return try sharedFilenames(vaults.map { try Self(home: catalog.home, root: $0.root) })
    }

    static func sharedFilenames(_ entries: [Self]) -> Set<String> {
        let candidates = entries.flatMap { $0.candidates(from: $0.seed) }
        let counts = Dictionary(grouping: candidates, by: { $0 })
        return Set(counts.filter { $0.value.count > 1 }.keys)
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

    func settingsFile(in catalog: VaultCatalogFile, prefix: UInt32) throws -> SettingsFile {
        let files = try candidates(from: prefix).map { try SettingsFile(catalog.location($0)) }
        let existing = files.filter { $0.bytes != nil }
        guard existing.count < 2, let current = existing.first ?? files.first else {
            throw WorkspaceFileError.externalChange
        }
        return current
    }

    func register(in catalog: VaultCatalogFile) throws {
        let bindings = try SettingsBindings.load(catalog)
        guard try bindings.lookup(self) == nil else { return }
        let current = try settingsFile(in: catalog, prefix: seed)
        if current.bytes != nil { try bindings.register(self, file: current.file) }
    }

    func resolve(
        _ current: SettingsFile, recorded: SettingsBindings.Entry?, in catalog: VaultCatalogFile
    ) throws -> Data? {
        guard let recorded else { return current.bytes }
        let previous = try recorded.prefix == seed ? current : settingsFile(in: catalog, prefix: recorded.prefix)
        // A crash between publishing the copy and updating the index can leave
        // both files present. Only byte-identical copies are safe to resume.
        guard previous.file.lastPathComponent == recorded.filename, let bytes = previous.bytes,
              current.bytes == nil || current.bytes == bytes else {
            throw WorkspaceFileError.externalChange
        }
        return bytes
    }
}

private struct SettingsFile {
    let file: URL
    let bytes: Data?

    init(_ url: URL) throws {
        file = url
        bytes = try settingsBytes(url)
    }
}

private struct SettingsBindings {
    struct Entry: Codable, Equatable {
        let prefix: UInt32
        let filename: String
    }

    let file: URL
    let original: Data?
    let records: [String: Entry]

    static func load(_ catalog: VaultCatalogFile) throws -> Self {
        let index = try catalog.location("list-settings-index-v1.json")
        let parent = index.deletingLastPathComponent()
        try managedWorkspaceText(parent.absoluteString, home: catalog.home).recover()
        return try Self(file: index)
    }

    init(file: URL) throws {
        self.file = file
        original = try settingsBytes(file)
        guard let original else {
            records = [:]
            return
        }
        records = try JSONDecoder().decode([String: Entry].self, from: original)
        guard try Self.encoded(records) == original else { throw CocoaError(.fileReadCorruptFile) }
    }

    func lookup(_ names: ExpoNames) throws -> Entry? {
        let record = records[names.relative]
        var candidates = names.candidates(from: names.seed)
        if let record {
            let prior = names.candidates(from: record.prefix)
            guard prior.contains(record.filename) else {
                throw CocoaError(.fileReadCorruptFile)
            }
            candidates.append(contentsOf: prior)
        }
        for (relative, other) in records where relative != names.relative && candidates.contains(other.filename) {
            throw WorkspaceFileError.externalChange
        }
        return record
    }

    func detach(_ names: ExpoNames) throws {
        guard try settingsBytes(file) == original else { throw WorkspaceFileError.externalChange }
        var updated = records
        updated[names.relative] = nil
        try Self.encoded(updated).write(to: file, options: .atomic)
    }

    func register(_ names: ExpoNames, file target: URL) throws {
        let entry = Entry(prefix: names.seed, filename: target.lastPathComponent)
        guard records[names.relative] != entry else { return }
        guard try settingsBytes(file) == original else { throw WorkspaceFileError.externalChange }
        var updated = records
        updated[names.relative] = entry
        try Self.encoded(updated).write(to: file, options: .atomic)
    }

    private static func encoded(_ records: [String: Entry]) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(records)
    }
}

private struct SettingsDocument {
    let names: ExpoNames
    let bindings: SettingsBindings
    let target: URL
    let missing: Bool
    let preferences: VaultListPreferences

    func connect() throws {
        guard let bytes = preferences.bytes else { return }
        if missing { try publish(bytes) }
        try bindings.register(names, file: target)
    }

    func remove() throws {
        guard let expected = preferences.bytes, try settingsBytes(target) == expected else {
            throw WorkspaceFileError.externalChange
        }
        try bindings.detach(names)
        try FileManager.default.removeItem(at: target)
    }

    func write(_ data: Data) throws {
        if let expected = preferences.bytes {
            guard try settingsBytes(target) == expected else { throw WorkspaceFileError.externalChange }
            try data.write(to: target, options: .atomic)
        } else {
            try publish(data)
            try bindings.register(names, file: target)
        }
        guard try settingsBytes(target) == data else { throw WorkspaceFileError.externalChange }
    }

    private func publish(_ bytes: Data) throws {
        let directory = target.deletingLastPathComponent()
        let manager = FileManager.default
        try manager.createDirectory(at: directory, withIntermediateDirectories: true)
        let temporary = directory.appendingPathComponent(UUID().uuidString)
        try bytes.write(to: temporary, options: .withoutOverwriting)
        defer { try? manager.removeItem(at: temporary) }
        try manager.moveItem(at: temporary, to: target)
    }
}

private func settingsBytes(_ file: URL) throws -> Data? {
    do {
        return try Data(contentsOf: file)
    } catch CocoaError.fileReadNoSuchFile {
        return nil
    }
}
