import Foundation

/// Desktop names only generated placeholders whose first nonempty body line is an H1.
struct AutomaticFilename {
    let note: Note
    let heading: String

    init?(_ note: Note) {
        guard Self.isPlaceholder(note.path), !note.isAttachment, !note.invalidFrontmatter,
              let heading = Self.heading(note) else { return nil }
        self.note = note
        self.heading = heading
    }

    private static func heading(_ note: Note) -> String? {
        let first = note.body.drop(while: \.isWhitespace).prefix { !$0.isNewline }
        guard first.trimmingCharacters(in: .whitespaces).hasPrefix("# "), !note.title.isEmpty else { return nil }
        return NotePreview(first.replacingOccurrences(of: "_", with: " ")).heading
    }

    private static func isPlaceholder(_ path: String) -> Bool {
        let name = (path as NSString).lastPathComponent
        guard name.hasPrefix("untitled-"), name.hasSuffix(".md") else { return false }
        let parts = name.dropLast(3).split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count >= 3, !parts[1].isEmpty, let digits = parts.last else { return false }
        return !digits.isEmpty && digits.utf8.allSatisfy { (48...57).contains($0) }
    }

    func move(in library: Library, vault: String, unavailable: [String] = []) -> NoteMove? {
        guard let current = library[note.path], current.source.utf8.elementsEqual(note.source.utf8) else { return nil }
        let paths = library.notes.map(\.path) + unavailable
        let filename = NoteFilename(note.path, occupied: paths)
        // Even a name like “Untitled Note 123” must leave the generated namespace.
        let slug = CreationPaths.slug(heading)
        let base = Self.isPlaceholder(slug + ".md") ? slug + "-note" : slug
        var candidate = filename.validate(base)
        var index = 2
        while candidate == .collision {
            let numbered = base + "-" + String(index)
            let unique = Self.isPlaceholder(numbered + ".md") ? numbered + "-note" : numbered
            candidate = filename.validate(unique)
            index += 1
        }
        guard let destination = candidate.destination else { return nil }
        return NoteMove(vault: vault, note: current, destination: destination)
    }
}
