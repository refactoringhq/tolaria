import Foundation

struct AllNotesFiles: Equatable, Sendable {
    var images = false
    var pdfs = false
    var unsupported = false

    // Visibility mirrors mobileNoteFilters. Rendering still uses AssetReference's safe preview kinds.
    private static let imageTypes: Set<String> = [
        "apng", "avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "svg", "tif", "tiff", "webp"
    ]

    func includes(_ path: String) -> Bool {
        guard AssetReference(path) != nil else { return false }
        let suffix = (path as NSString).pathExtension.lowercased()
        if suffix == "markdown" { return false }
        if suffix == "pdf" { return pdfs }
        return Self.imageTypes.contains(suffix) ? images : unsupported
    }
}

struct PrimaryListDraft: Equatable, Sendable {
    let scope: CollectionScope
    var fields: [String]
    var files: AllNotesFiles
}

/// Only edit the selected configuration keys. Preserve the exact source for
/// compare-before-save and the original JSON for settings this version cannot interpret.
struct VaultListPreferences: Sendable {
    var origin: String?
    private(set) var source: String?
    var bytes: Data? { source.map { Data($0.utf8) } }
    private(set) var files = AllNotesFiles()
    private(set) var defaultNoteWidth: NoteWidth?
    private(set) var displayModes = [String: InspectorKind]()
    private var inbox = [String]()
    private var allNotes = [String]()

    init() {}

    init(source: String) throws {
        self.source = source
        let config = try ListJSON.object(source)
        inbox = ListJSON.fields(config["inbox"])
        allNotes = ListJSON.fields(config["allNotes"])
        files = ListJSON.files(config["allNotes"])
        displayModes = ListJSON.modes(config)
        defaultNoteWidth = NoteWidth.decode(config["defaultNoteWidth"])
    }

    func fields(for scope: CollectionScope) -> [String] {
        switch scope {
        case .inbox: inbox
        case .all: allNotes
        default: []
        }
    }

    func draft(for scope: CollectionScope) -> PrimaryListDraft {
        PrimaryListDraft(scope: scope, fields: fields(for: scope), files: files)
    }

    func applying(_ draft: PrimaryListDraft) throws -> Self {
        guard draft.scope == .all || draft.scope == .inbox else { throw CocoaError(.fileWriteInvalidFileName) }
        let key = draft.scope == .all ? "allNotes" : "inbox"
        var config = try ListJSON.object(source ?? "{}")
        var group = try ListJSON.editable(config[key])
        let updated = Self.normalized(draft.fields)
        if updated != fields(for: draft.scope) {
            group["noteListProperties"] = try ListJSON.replacingFields(group["noteListProperties"], with: updated)
        }
        if draft.scope == .all, files != draft.files {
            group["fileVisibility"] = try ListJSON.patching(group["fileVisibility"], from: files, to: draft.files)
        }
        config[key] = group.source
        var result = try Self(source: config.source)
        result.origin = origin
        return result
    }

    static func normalized(_ keys: [String]) -> [String] {
        var seen = Set<String>()
        return keys.compactMap { key in
            let name = key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, seen.insert(name.lowercased()).inserted else { return nil }
            return name
        }
    }
}

private enum ListJSON {
    static func object(_ source: String) throws -> WhiteboardObject {
        let json = try JSONSerialization.jsonObject(with: Data(source.utf8))
        guard json is [String: Any], let object = WhiteboardObject(source) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        return object
    }

    static func editable(_ source: String?) throws -> WhiteboardObject {
        guard let source, source.trimmingCharacters(in: .whitespacesAndNewlines) != "null" else {
            return try object("{}")
        }
        return try object(source)
    }

    static func fields(_ source: String?) -> [String] {
        guard let group = try? editable(source), let raw = group["noteListProperties"],
              let values = try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [Any] else { return [] }
        return VaultListPreferences.normalized(values.compactMap { $0 as? String })
    }

    static func files(_ source: String?) -> AllNotesFiles {
        guard let group = try? editable(source), let flags = try? editable(group["fileVisibility"]) else {
            return AllNotesFiles()
        }
        func enabled(_ name: String) -> Bool {
            flags[name]?.trimmingCharacters(in: .whitespacesAndNewlines) == "true"
        }
        return AllNotesFiles(images: enabled("images"), pdfs: enabled("pdfs"), unsupported: enabled("unsupported"))
    }

    static func modes(_ config: WhiteboardObject) -> [String: InspectorKind] {
        let current = config["propertyDisplayModes"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        let source = current == "null" ? nil : current
        guard let object = try? editable(source ?? config["property_display_modes"]) else { return [:] }
        var result = [String: InspectorKind]()
        for key in object.keys {
            let name = key.trimmingCharacters(in: .whitespacesAndNewlines)
            if !name.isEmpty, let mode = displayMode(object[key]) { result[name] = mode }
        }
        return result
    }

    private static func displayMode(_ raw: String?) -> InspectorKind? {
        guard let raw, let mode = try? JSONDecoder().decode(String.self, from: Data(raw.utf8)) else { return nil }
        switch mode {
        case "text", "list": return nil
        case "tags": return .list
        default: return InspectorKind(rawValue: mode)
        }
    }

    static func replacingFields(_ prior: String?, with keys: [String]) throws -> String {
        if let prior, prior.trimmingCharacters(in: .whitespacesAndNewlines) != "null" {
            _ = try JSONDecoder().decode([String].self, from: Data(prior.utf8))
        }
        if keys.isEmpty { return "null" }
        guard let encoded = WhiteboardObject.encode(keys) else { throw CocoaError(.fileWriteUnknown) }
        return encoded
    }

    static func patching(_ prior: String?, from existing: AllNotesFiles, to updated: AllNotesFiles) throws -> String {
        var flags = try editable(prior)
        let fields: [String: KeyPath<AllNotesFiles, Bool>] = [
            "images": \.images, "pdfs": \.pdfs, "unsupported": \.unsupported
        ]
        for key in fields.keys.sorted() {
            guard let field = fields[key] else { continue }
            let value = updated[keyPath: field]
            guard prior == nil || existing[keyPath: field] != value else { continue }
            if let raw = flags[key] { _ = try JSONDecoder().decode(Bool.self, from: Data(raw.utf8)) }
            flags[key] = String(value)
        }
        return flags.source
    }
}
