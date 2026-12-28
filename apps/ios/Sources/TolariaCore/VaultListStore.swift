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

    /// Bind unopened vaults at startup without opening their files or replaying
    /// their journals. The payload is validated and copied only on first use.
    static func registerExisting(_ vaults: [Vault], home: URL) {
        let catalog = VaultCatalogFile(home: home)
        guard let bindings = try? SettingsBindings.load(catalog),
              let origins = try? ExpoSettingsOrigins(vaults, in: catalog) else { return }
        for location in origins.current where bindings.records[location.names.relative] == nil {
            guard origins.permits(location.names) else { continue }
            try? location.names.register(in: catalog, location: location, origins: origins)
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

    // A receipt also reserves names for vaults that are no longer in the catalog.
    // An unreadable history cannot establish that a file is unassigned.
    func unassignedSettings(in catalog: VaultCatalogFile) throws -> [String] {
        guard let library = try catalog.read()?.library(home: home),
              library.active?.root.standardizedFileURL.path == root.standardizedFileURL.path else { return [] }
        let origins = try ExpoSettingsOrigins(library.vaults, in: catalog)
        guard origins.unreadable?.isEmpty == true else { return [] }
        let bindings = try SettingsBindings.load(catalog)
        var reserved = origins.reservedFiles
        for (relative, entry) in bindings.records {
            let names = ExpoNames(relative: relative, seed: entry.prefix)
            _ = try bindings.lookup(names)
            reserved.formUnion(names.candidates(from: entry.prefix))
        }
        let directory = bindings.file.deletingLastPathComponent()
        let files = try FileManager.default.contentsOfDirectory(atPath: directory.path)
        return files.filter { !reserved.contains($0) }
    }

    private func document() throws -> SettingsDocument {
        let names = try ExpoNames(home: home, root: root)
        let catalog = VaultCatalogFile(home: home)
        let bindings = try names.verifiedBindings(in: catalog)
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

private extension ExpoNames {
    // Opening from checkout recovery can bypass normal startup. Retry the
    // association here so failed index writes never become editable defaults.
    func verifiedBindings(in catalog: VaultCatalogFile) throws -> SettingsBindings {
        let vaults = try catalog.read()?.library(home: catalog.home).vaults ?? []
        let origins = try ExpoSettingsOrigins(vaults, in: catalog)
        guard origins.permits(self) else { throw WorkspaceFileError.externalChange }
        let bindings = try SettingsBindings.load(catalog)
        guard bindings.records[relative] == nil,
              let location = origins.current.first(where: { $0.names == self }) else { return bindings }
        guard origins.unreadable?.isEmpty != true || !origins.previous(for: location).isEmpty else {
            return bindings
        }
        try register(in: catalog, location: location, origins: origins)
        return try SettingsBindings.load(catalog)
    }

    func settingsFile(in catalog: VaultCatalogFile, prefix: UInt32) throws -> SettingsFile {
        let files = try candidates(from: prefix).map { try SettingsFile(catalog.location($0)) }
        let existing = files.filter { $0.bytes != nil }
        guard existing.count < 2, let current = existing.first ?? files.first else {
            throw WorkspaceFileError.externalChange
        }
        return current
    }

    func existingFile(in catalog: VaultCatalogFile) throws -> URL? {
        let urls = try candidates(from: seed).map { try catalog.location($0) }
        let existing = try urls.filter(settingsFileExists)
        guard existing.count < 2 else { throw WorkspaceFileError.externalChange }
        return existing.first
    }

    func register(
        in catalog: VaultCatalogFile, location: ExpoSettingsOrigins.Location, origins: ExpoSettingsOrigins
    ) throws {
        let bindings = try SettingsBindings.load(catalog)
        guard try bindings.lookup(self) == nil else { return }
        if let current = try existingFile(in: catalog) {
            try bindings.register(self, file: current)
            return
        }
        try checkUnreadable(origins, in: catalog)
        let previous = origins.previous(for: location).filter(origins.permits)
        // A preparatory release may have run in several containers. A second
        // surviving file would make the original association ambiguous.
        let matches = try previous.compactMap { origin -> (Self, URL)? in
            try origin.existingFile(in: catalog).map { (origin, $0) }
        }
        guard matches.count < 2 else { throw WorkspaceFileError.externalChange }
        guard let (origin, file) = matches.first,
              try bindings.lookup(origin) == nil else { return }
        try bindings.register(origin, file: file)
    }

    private func checkUnreadable(_ origins: ExpoSettingsOrigins, in catalog: VaultCatalogFile) throws {
        guard let seeds = origins.unreadable else { throw CocoaError(.fileReadCorruptFile) }
        for prefix in seeds {
            let candidate = Self(relative: relative, seed: prefix)
            if try candidate.existingFile(in: catalog) != nil { throw CocoaError(.fileReadCorruptFile) }
        }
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

private func settingsFileExists(_ file: URL) throws -> Bool {
    do {
        let metadata = try FileManager.default.attributesOfItem(atPath: file.path)
        guard metadata[.type] as? FileAttributeType == .typeRegular else {
            throw WorkspaceFileError.invalidPath
        }
        return true
    } catch CocoaError.fileReadNoSuchFile {
        return false
    }
}

private func settingsBytes(_ file: URL) throws -> Data? {
    guard try settingsFileExists(file) else { return nil }
    return try Data(contentsOf: file)
}
