import Foundation

/// A display override belongs to the exact, trimmed property name across a single vault.
/// Text restores automatic detection. The mobile and desktop wire name for a list is tags.
struct PropertyDisplayEdit: Sendable {
    let key: String
    let kind: InspectorKind?

    init(key: String, kind: InspectorKind?) {
        self.key = key.trimmingCharacters(in: .whitespacesAndNewlines)
        self.kind = kind == .text ? nil : kind
    }

    func changes(_ preferences: VaultListPreferences) -> Bool {
        !key.isEmpty && preferences.displayModes[key] != kind
    }

    fileprivate func apply(to map: inout WhiteboardObject) throws {
        let matches = map.keys.filter { $0.trimmingCharacters(in: .whitespacesAndNewlines) == key }
        guard matches.count < 2 else { throw CocoaError(.fileReadCorruptFile) }
        let name = matches.first ?? key
        if let prior = map[name] {
            let mode = try JSONDecoder().decode(String.self, from: Data(prior.utf8))
            guard Self.recognizes(mode) else { throw CocoaError(.fileReadCorruptFile) }
        }
        map[name] = try kind.map { try NoteValue.quoted($0 == .list ? "tags" : $0.rawValue) }
    }

    private static func recognizes(_ mode: String) -> Bool {
        if mode == "tags" { return true }
        return mode != "list" && InspectorKind(rawValue: mode) != nil
    }
}

extension VaultListPreferences {
    func suggestedKind(for key: String) -> InspectorKind {
        let name = key.trimmingCharacters(in: .whitespacesAndNewlines)
        return displayModes[name] ?? InspectorKind.suggested(for: name)
    }

    func applying(_ edit: PropertyDisplayEdit) throws -> Self {
        guard edit.changes(self) else { return self }
        guard var config = WhiteboardObject(source ?? "{}") else { throw CocoaError(.fileReadCorruptFile) }
        var modes = try PropertyModeMap(config)
        try modes.update(edit, in: &config)
        var updated = try Self(source: config.source)
        guard updated.displayModes[edit.key] == edit.kind else { throw CocoaError(.fileWriteUnknown) }
        updated.origin = origin
        return updated
    }
}

extension VaultListStore {
    func save(_ edit: PropertyDisplayEdit, replacing previous: VaultListPreferences) throws -> VaultListPreferences {
        try write(replacing: previous) { try previous.applying(edit) }
    }
}

private struct PropertyModeMap {
    private static let current = "propertyDisplayModes"
    private static let legacy = "property_display_modes"
    private let usingLegacy: Bool
    private var values: WhiteboardObject

    init(_ config: WhiteboardObject) throws {
        let primary = Self.nonNull(config[Self.current])
        let secondary = Self.nonNull(config[Self.legacy])
        usingLegacy = primary == nil && secondary != nil
        let source = primary ?? secondary ?? "{}"
        guard source.first == "{", let object = WhiteboardObject(source) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        values = object
    }

    mutating func update(_ edit: PropertyDisplayEdit, in config: inout WhiteboardObject) throws {
        try edit.apply(to: &values)
        if usingLegacy { config[Self.legacy] = nil }
        // A null current map would reactivate any dormant legacy map on the next launch.
        let empty = values.keys.isEmpty && Self.nonNull(config[Self.legacy]) == nil
        config[Self.current] = empty ? "null" : values.source
    }

    private static func nonNull(_ source: String?) -> String? {
        let value = source?.trimmingCharacters(in: .whitespacesAndNewlines)
        return value == "null" ? nil : value
    }
}
