import Foundation

/// Quick Find ranks a short list of destinations. Replacements scan the
/// complete scoped collection, case-sensitively and without regex expansion.
struct VaultReplacementQuery: Sendable {
    let find: String
    let replacement: String
    var archived = false
    var within: Set<String>?

    var valid: Bool {
        !find.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
            !find.utf8.elementsEqual(replacement.utf8) && singleLine(find) && singleLine(replacement)
    }

    func review(_ notes: [Note], root: URL) throws -> VaultReplacement {
        guard valid else { throw VaultReplacement.Failure.invalid }
        let identity = try WorkspaceDirectoryIdentity(root)
        var budget = ReplacementBudget()
        var changes: [VaultReplacement.Change] = []
        for note in notes {
            try Task.checkCancellation()
            guard includes(note), let change = try change(note, root: root, budget: &budget) else { continue }
            changes.append(change)
        }
        try identity.requireMatch(root)
        guard Set(changes.map(\.path)).count == changes.count else { throw VaultReplacement.Failure.invalid }
        return VaultReplacement(root: identity, changes: changes)
    }

    private func singleLine(_ text: String) -> Bool {
        text.utf8.count <= 1_024 && !text.utf8.contains(0) && text.rangeOfCharacter(from: .newlines) == nil
    }

    private func includes(_ note: Note) -> Bool {
        note.archived == archived && within?.contains(note.path) != false && isEditableBody(note)
    }

    private func isEditableBody(_ note: Note) -> Bool {
        note.path.isMarkdownPath && !note.invalidFrontmatter && !note.displaysAsSheet &&
            !note.isAttachment && !TypeName(note.type).isDefinition
    }

    private func change(_ note: Note, root: URL, budget: inout ReplacementBudget) throws -> VaultReplacement.Change? {
        let body = note.body as NSString
        var position = 0
        var lines: [VaultReplacement.Line] = []
        var updated = ""
        while let range = nextLine(in: body, from: position) {
            try Task.checkCancellation()
            let line = try replace(in: body, range: range)
            try budget.include(line)
            lines.append(line)
            updated += body.substring(with: NSRange(location: position, length: range.location - position))
            updated += line.after
            position = NSMaxRange(range)
        }
        guard !lines.isEmpty else { return nil }
        updated += body.substring(from: position)
        let source = try rebuilding(note, body: updated)
        try budget.include(note, after: source)
        return try VaultReplacement.Change(lines: lines, note: note, content: source, in: root)
    }

    private func rebuilding(_ note: Note, body updated: String) throws -> String {
        // Editor body replacement normalizes line endings. Preserve even a
        // mixed CRLF/LF document and the exact original preamble here.
        let prefix = note.source.utf8.dropLast(note.body.utf8.count)
        guard let header = workspaceUTF8(Data(prefix)) else { throw VaultReplacement.Failure.invalid }
        let source = header + updated
        let document = MarkdownDocument(source)
        guard !document.unclosed, document.body.utf8.elementsEqual(updated.utf8) else {
            throw VaultReplacement.Failure.invalid
        }
        return source
    }

    private func nextLine(in text: NSString, from start: Int) -> NSRange? {
        guard let hit = nextHit(in: text, from: start, until: text.length) else { return nil }
        var first = 0
        var end = 0
        text.getLineStart(&first, end: nil, contentsEnd: &end, for: hit)
        return NSRange(location: first, length: end - first)
    }

    // A literal NSString match can be just the base of an accented letter or
    // one component of a joined emoji. Never remove a fraction of a character.
    private func nextHit(in text: NSString, from start: Int, until end: Int) -> NSRange? {
        var offset = start
        while offset < end {
            let remaining = NSRange(location: offset, length: end - offset)
            let hit = text.range(of: find, options: .literal, range: remaining)
            guard hit.location != NSNotFound else { return nil }
            if text.rangeOfComposedCharacterSequences(for: hit) == hit { return hit }
            offset = NSMaxRange(text.rangeOfComposedCharacterSequence(at: hit.location))
        }
        return nil
    }

    private func replace(in text: NSString, range: NSRange) throws -> VaultReplacement.Line {
        guard range.length <= 4_096 else { throw VaultReplacement.Failure.limit }
        let before = text.substring(with: range)
        let end = NSMaxRange(range)
        var offset = range.location
        var count = 0
        var after = ""
        while let hit = nextHit(in: text, from: offset, until: end) {
            after += text.substring(with: NSRange(location: offset, length: hit.location - offset))
            after += replacement
            offset = NSMaxRange(hit)
            count += 1
            guard count <= 500, after.utf16.count <= 4_096 else { throw VaultReplacement.Failure.limit }
        }
        after += text.substring(with: NSRange(location: offset, length: end - offset))
        guard count > 0, after.utf16.count <= 4_096 else { throw VaultReplacement.Failure.limit }
        return VaultReplacement.Line(before: before, after: after, count: count)
    }
}

/// Never truncate a preview or fall back to a partial write for large searches.
private struct ReplacementBudget {
    private var files = 100
    private var occurrences = 500
    private var bytes = 8 * 1_024 * 1_024

    mutating func include(_ line: VaultReplacement.Line) throws {
        occurrences -= line.count
        if occurrences < 0 { throw VaultReplacement.Failure.limit }
    }

    mutating func include(_ note: Note, after: String) throws {
        files -= 1
        bytes -= note.source.utf8.count + after.utf8.count
        if files < 0 || bytes < 0 { throw VaultReplacement.Failure.limit }
    }
}
