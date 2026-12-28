import Foundation

/// A snapshot for explicit copying. An unclaimed filename never establishes ownership.
struct LegacyPreferenceChoice: Identifiable, Sendable {
    let id: String
    let modified: Date
    let preferences: VaultListPreferences

    fileprivate init?(_ name: String, catalog: VaultCatalogFile, destination: String) {
        guard name.hasPrefix("vault-"), name.hasSuffix(".json"),
              let number = UInt32(name.dropFirst(6).dropLast(5), radix: 36),
              ExpoNames.filename(number) == name,
              let file = try? catalog.location(name),
              let attributes = try? FileManager.default.attributesOfItem(atPath: file.path),
              attributes[.type] as? FileAttributeType == .typeRegular,
              let size = attributes[.size] as? Int, size <= 1_048_576,
              let date = attributes[.modificationDate] as? Date,
              let source = try? String(contentsOf: file, encoding: .utf8),
              var saved = try? VaultListPreferences(source: source), saved.hasVisibleSettings else { return nil }
        saved.origin = destination
        id = name
        modified = date
        preferences = saved
    }
}

private extension VaultListPreferences {
    var hasVisibleSettings: Bool {
        defaultNoteWidth != nil || !displayModes.isEmpty || files != AllNotesFiles()
            || !fields(for: .inbox).isEmpty || !fields(for: .all).isEmpty
    }
}

extension VaultListStore {
    func legacyChoices() throws -> [LegacyPreferenceChoice] {
        try workspaceMutationLock.withLock {
            let catalog = VaultCatalogFile(home: home)
            let files = try unassignedSettings(in: catalog)
            guard !files.isEmpty else { return [] }
            let current = try read()
            guard current.bytes == nil, let destination = current.origin else { return [] }
            var seen = Set<Data>()
            var results = [LegacyPreferenceChoice]()
            for file in files.sorted() {
                try Task.checkCancellation()
                guard let choice = LegacyPreferenceChoice(file, catalog: catalog, destination: destination),
                      let data = choice.preferences.bytes, seen.insert(data).inserted else { continue }
                results.append(choice)
            }
            return results.sorted { $0.modified > $1.modified }
        }
    }

    // Recheck the selection here. The normal undo journal compares the destination
    // again when it actually applies the edit, including after an interruption.
    func copying(
        _ selection: LegacyPreferenceChoice, into original: VaultListPreferences
    ) throws -> VaultListPreferences {
        guard original.bytes == nil, original.origin == selection.preferences.origin,
              let choice = try legacyChoices().first(where: { $0.id == selection.id }),
              choice.preferences.origin == original.origin,
              choice.preferences.bytes == selection.preferences.bytes else {
            throw WorkspaceFileError.externalChange
        }
        return choice.preferences
    }
}
