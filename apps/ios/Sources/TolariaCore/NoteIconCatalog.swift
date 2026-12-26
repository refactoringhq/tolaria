import Foundation

enum NoteIconValue: Equatable {
    case emoji(String)
    case phosphor(String)
    case remote(RemotePicture)

    static func clean(_ input: String?) -> String? {
        guard let value = input?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty, !value.contains(where: \.isNewline) else { return nil }
        // NoteValue treats a bracketed value as a YAML list. Icon fields must stay scalar.
        if value.hasPrefix("[") && value.hasSuffix("]") { return nil }
        return value
    }
}

struct NoteIconCatalog {
    private let names: [String: String]

    init(names: some Sequence<String>) {
        self.names = Dictionary(names.map { (Self.key($0), $0) }, uniquingKeysWith: min)
    }

    func resolve(_ input: String?) -> NoteIconValue? {
        guard let value = NoteIconValue.clean(input) else { return nil }
        if Self.isEmoji(value) { return .emoji(value) }
        if value.contains(":") { return RemotePicture(value).map(NoteIconValue.remote) }
        guard !value.contains("/") else { return nil }
        let key = Self.key(value)
        let normalized = key.hasSuffix("icon") ? String(key.dropLast(4)) : key
        let alias = Self.aliases[normalized] ?? normalized
        return names[alias].map(NoteIconValue.phosphor)
    }

    private static func key(_ value: String) -> String {
        value.lowercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }
    }

    private static func isEmoji(_ value: String) -> Bool {
        guard value.count == 1, let first = value.unicodeScalars.first else { return false }
        if first.properties.isEmojiPresentation { return true }
        return first.properties.isEmoji && value.unicodeScalars.contains("\u{FE0F}")
    }

    // Mirrors MobileWorkspaceIconResolver. Aliases take priority over literal Phosphor names.
    private static let aliases = [
        "area": "palette", "file": "filetext", "folder": "folderopen", "goal": "target",
        "inbox": "tray", "journal": "bookbookmark", "movie": "ticket", "note": "filetext",
        "people": "users", "person": "users", "procedure": "stacksimple", "project": "folderopen",
        "quarter": "calendarblank", "resource": "books", "resources": "books", "responsibility": "gear",
        "sheet": "calculator", "stack": "stacksimple", "view": "funnel", "year": "lighthouse"
    ]
}
