import Foundation

struct NotePreview {
    let heading: String?
    let snippet: String
    let links: [String]

    init(_ body: String) {
        let excerpt = Excerpt(body[...])
        let lines = excerpt.lines
        heading = lines.first.flatMap(Self.title)
        let fallbackLines = heading == nil ? lines[...] : lines.dropFirst()
        let fallback = fallbackLines.first {
            !Self.opensCodeBlock($0) && !Self.stripMarkdown(Self.stripMarkers($0)).isEmpty
        }
        snippet = excerpt.summary ?? Self.summary(Self.stripMarkers(fallback ?? ""))
        var scan = LinkScan()
        for line in lines { scan.read(line) }
        links = scan.targets.sorted()
    }

    fileprivate struct Excerpt {
        let lines: [String]
        let summary: String?

        init(_ body: Substring) {
            lines = Self.lines(in: body)
            guard let line = lines.first(where: NotePreview.preferred) else {
                summary = nil
                return
            }
            let title = line.contains("|") ? Self.tableHeader(in: body) : nil
            summary = NotePreview.summary(title ?? NotePreview.stripMarkers(line))
        }

        private static func lines(in body: Substring) -> [String] {
            body.split(whereSeparator: \.isNewline).map {
                $0.trimmingCharacters(in: .whitespaces)
            }.filter { !$0.isEmpty }
        }

        // A pipe in prose or a wikilink should stay literal unless the
        // block parser finds a table at the start of the preview.
        private static func tableHeader(in body: Substring) -> String? {
            let opening = String(body.prefix(4_096))
            guard opening.contains("---"), let table = MarkdownBlocks(opening).tables.first else { return nil }
            let prefix = (opening as NSString).substring(to: table.range.location)
            guard !lines(in: prefix[...]).contains(where: NotePreview.preferred) else { return nil }
            return table.title
        }
    }

    private static func summary(_ line: String) -> String {
        let text = stripMarkdown(line)
        return text.count > 160 ? String(text.prefix(160)).trimmingCharacters(in: .whitespaces) + "..." : text
    }

    fileprivate static func title(_ line: String) -> String? {
        guard line.first == "#", line.dropFirst().first?.isWhitespace == true else { return nil }
        return stripMarkdown(String(line.dropFirst()))
    }

    private static func opensCodeBlock(_ line: String) -> Bool {
        line.hasPrefix("~~~") || line.hasPrefix("```") && !line.drop(while: { $0 == "`" }).contains("`")
    }

    fileprivate static func preferred(_ line: String) -> Bool {
        guard !line.hasPrefix("#"), !opensCodeBlock(line) else { return false }
        if line.count >= 3, line.allSatisfy({ "-*_".contains($0) }) { return false }
        return !stripMarkdown(stripMarkers(line)).isEmpty
    }

    private static func stripMarkers(_ line: String) -> String {
        line.replacingOccurrences(of: #"^[\s>*-]+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^\[[ xX]\]\s+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^\d+[.)]\s+"#, with: "", options: .regularExpression)
    }

    private static func stripMarkdown(_ line: String) -> String {
        line.replacingOccurrences(of: #"!\[[^\]]*\]\([^)]*\)"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"!\[\[[^\]]+\]\]"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\[\[[^\]|]+\|([^\]]+)\]\]"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: #"\[\[([^\]]+)\]\]"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: #"\[([^\]]+)\]\([^)]+\)"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: "[*_>#~`]", with: "", options: .regularExpression)
            .split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}

private struct LinkScan {
    private static let pattern = try? NSRegularExpression(pattern: MarkdownSyntax.wikiLinkPattern)
    private var fence: Substring?
    private(set) var targets = Set<String>()

    mutating func read(_ line: String) {
        if inFence(line) { return }
        guard line.contains("[["), let pattern = Self.pattern else { return }
        let span = NSRange(line.startIndex..., in: line)
        let code = InlineCode.tokens(in: line, line: span)
        for match in pattern.matches(in: line, range: span) {
            if code.contains(where: { NSIntersectionRange(match.range, $0.range).length > 0 }) { continue }
            guard let range = Range(match.range(at: 1), in: line) else { continue }
            let target = line[range].trimmingCharacters(in: .whitespaces)
            if !target.isEmpty { targets.insert(target) }
        }
    }

    private mutating func inFence(_ line: String) -> Bool {
        guard line.first == "~" || line.first == "`" else { return fence != nil }
        let marker = line.prefix { $0 == line.first }
        guard marker.count >= 3 else { return fence != nil }
        if let current = fence {
            if current.first == marker.first, current.count <= marker.count, marker.count == line.count {
                fence = nil
            }
            return true
        }
        if marker.first == "`", line.dropFirst(marker.count).contains("`") { return false }
        fence = marker
        return true
    }
}

struct NoteRowPreview {
    let title: String
    let snippet: String

    init(note: Note, draft: String? = nil, placeholder: String? = nil) {
        guard let draft, note.canPreviewBody,
              let excerpt = draft.prefix(1_024).visibleNoteBody(for: note) else {
            title = note.title
            snippet = note.snippet
            return
        }
        // Only the visible editor row follows input. Never scan a whole document for
        // links or parse its frontmatter on every keystroke.
        let preview = NotePreview.Excerpt(excerpt)
        let heading = preview.lines.first.flatMap(NotePreview.title)
        title = heading ?? note.field("title") ?? placeholder ?? note.title
        snippet = preview.summary ?? (excerpt.endIndex == draft.endIndex ? "" : note.snippet)
    }
}

private extension Substring {
    /// A live draft may introduce a new header. Parse only the bounded
    /// excerpt and preserve its original indices for preview truncation.
    func visibleNoteBody(for note: Note) -> Substring? {
        guard hasPrefix("---") || hasPrefix("\u{FEFF}---") else { return self }
        if note.hasFrontmatter {
            // The editor already removed this header. Preserve thematic breaks
            // in the body, but reject an accidentally supplied raw snapshot.
            return utf8.elementsEqual(note.source.prefix(1_024).utf8) ? nil : self
        }
        let document = MarkdownDocument(String(self))
        return document.unclosed ? nil : suffix(document.body.count)
    }
}
