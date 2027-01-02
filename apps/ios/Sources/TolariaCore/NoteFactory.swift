import Foundation

enum NoteCreationError: Error {
    case duplicatePath
    case duplicateType
    case invalidFolder
    case invalidType
    case invalidDefault
}

/// Plan an in-memory note. The caller must still perform a create-only disk write.
enum NoteFactory {
    static let emptyDraftBody = "\n# \n\n"

    // Templates can supply their own empty heading and surrounding line breaks.
    // Only the session that created the note can mark it for discard.
    static func isBlankDraftBody(_ body: String) -> Bool {
        let content = body.drop(while: \.isWhitespace)
        guard let first = content.first else { return true }
        return first == "#" && content.dropFirst().allSatisfy(\.isWhitespace)
    }

    static func make(
        title: String, type: String, folder: String?, notes: [Note], now: Date, organized: Bool = false
    ) throws -> Note {
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let requested = TypeName(type)
        if requested.isDefinition {
            return try TypeDefinition.create(name: title, notes: notes, now: now).note
        }
        let definition = try TypeDefinition.lookup(requested, in: notes)
        let resolved = definition?.name ?? requested.instanceName
        let paths = CreationPaths(notes)
        let stem = title.isEmpty ? "untitled-\(resolved)-\(Int(now.timeIntervalSince1970.rounded(.down)))" : title
        let path = try paths.destination(stem: stem, folder: folder, unique: title.isEmpty)
        let draft = Draft(title: title, type: resolved, definition: definition)
        let source = try draft.content(organized: organized)
        let note = Note(path: path, source: source, modified: now)
        guard !note.invalidFrontmatter else { throw NoteCreationError.invalidDefault }
        return note
    }

    /// Call after successfully creating a note. Include it in the collision check.
    static func defaultNoteTypeIfMissing(notes: [Note], now: Date) -> Note? {
        try? TypeDefinition.create(name: "Note", notes: notes, now: now).note
    }

    private struct Draft {
        let title: String
        let type: String
        let definition: TypeDefinition?

        func content(organized: Bool) throws -> String {
            var lines = ["---"]
            if !title.isEmpty { lines.append("title: " + (try TypeDefaults.text(title))) }
            lines.append("type: " + (try TypeDefaults.text(type)))
            if organized { lines.append("_organized: true") }
            if let definition { lines += try TypeDefaults.lines(for: definition.note) }
            lines.append("---\n")
            return lines.joined(separator: "\n") + body
        }

        private var body: String {
            let template = definition?.template ?? ""
            if title.isEmpty && !template.drop(while: \.isWhitespace).hasPrefix("# ") {
                return NoteFactory.emptyDraftBody + template
            }
            return template.isEmpty ? "" : "\n" + template
        }
    }
}

struct TypeName {
    let name: String
    private static let builtIn = [
        "note": "Note", "notes": "Note", "event": "Event", "person": "Person", "project": "Project"
    ]

    init(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = InspectorLink(trimmed)?.target ?? trimmed
        name = title.stem
    }

    var isDefinition: Bool { name.lowercased() == "type" }
    var normalized: String { Self.builtIn[name.lowercased()] ?? name }
    var instanceName: String { normalized.isEmpty ? "Note" : normalized }
    var slug: String { CreationPaths.slug(normalized) }

    func matches(_ note: Note) -> Bool {
        let names = [note.title] + note.aliases
        return names.contains { TypeName($0).slug == slug }
    }

    func matchesPath(_ note: Note) -> Bool {
        note.path.isMarkdownPath && note.path.stem.lowercased() == name.lowercased()
    }
}

struct CreationPaths {
    private let occupied: Set<String>

    init(_ notes: [Note]) {
        occupied = Set(notes.map { $0.path.stem.lowercased() })
    }

    // Match desktop noteSlug.ts. Preserve non-Latin letters and normalize
    // compatibility forms before testing filename collisions.
    static func slug(_ title: String) -> String {
        let value = title.precomposedStringWithCompatibilityMapping.lowercased()
        let words = value.split { !$0.isLetter && !$0.isNumber }
        return words.isEmpty ? "untitled" : words.joined(separator: "-")
    }

    func destination(stem: String, folder: String?, unique: Bool) throws -> String {
        let base = try prefix(folder) + Self.slug(stem)
        var path = base + ".md"
        var index = 2
        while occupied.contains(path.stem.lowercased()) {
            guard unique else { throw NoteCreationError.duplicatePath }
            path = base + "-" + String(index) + ".md"
            index += 1
        }
        return path
    }

    private func prefix(_ folder: String?) throws -> String {
        guard let folder, !folder.isEmpty else { return "" }
        let components = folder.split(separator: "/", omittingEmptySubsequences: false)
        guard components.allSatisfy(Self.safeComponent) else { throw NoteCreationError.invalidFolder }
        return folder + "/"
    }

    private static func safeComponent(_ component: Substring) -> Bool {
        if ["", ".", "..", ".git", ".tolaria"].contains(component.lowercased()) { return false }
        return !component.contains("\\") && component.rangeOfCharacter(from: .controlCharacters) == nil
    }
}
