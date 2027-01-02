import Foundation

struct Note: Hashable, Identifiable {
    let path: String
    let source: String
    let modified: Date
    let created: Date?
    let title: String
    let snippet: String
    let links: [String]
    let type: String
    let favorite: Bool
    let archived: Bool
    let organized: Bool
    let isAttachment: Bool
    let invalidFrontmatter: Bool
    private let document: MarkdownDocument
    private let header: NoteHeader?

    init(path: String, source: String, modified: Date) {
        self.init(path: path, source: source, modified: modified, created: modified)
    }

    init(path: String, source: String, modified: Date, created: Date?) {
        self.init(path: path, source: source, modified: modified, created: created, previous: nil)
    }

    /// Only revisions of this same note can borrow last-known metadata. The
    /// current source, not the fallback header, always determines editability.
    func revised(source: String, modified: Date) -> Note {
        Note(path: path, source: source, modified: modified, created: created, previous: self)
    }

    private init(path: String, source: String, modified: Date, created: Date?, previous: Note?) {
        self.path = path
        self.source = source
        self.modified = modified
        self.created = created
        let split = MarkdownDocument(source)
        let parsed = split.unclosed ? nil : try? NoteHeader(split.yaml)
        invalidFrontmatter = parsed == nil
        let metadata = parsed ?? previous?.header
        // An unclosed header leaves the entire document in body for raw repair.
        // None of those bytes can safely supply excerpts or links to the index.
        let preview = NotePreview(split.unclosed ? "" : split.body)
        let retained = split.unclosed ? previous : nil
        document = split
        header = metadata
        title = retained?.title ?? preview.heading ?? metadata?.first("title") ?? Self.fileTitle(path)
        snippet = retained?.snippet ?? preview.snippet
        links = retained?.links ?? preview.links
        type = Self.typeName(metadata)
        favorite = metadata?.flag("_favorite") ?? false
        archived = metadata?.flag("_archived") ?? false
        organized = metadata?.flag("_organized") ?? false
        isAttachment = path.lowercased().split(separator: "/").dropLast().contains("attachments")
    }

    var id: String { path }
    var body: String { document.body }
    var canPreviewBody: Bool { !document.unclosed }
    var status: String { header?.first("status") ?? "" }
    var tags: [String] { header?.items("tags") ?? [] }
    var aliases: [String] { header?.items("aliases") ?? [] }
    var fields: [String: String] { header?.fields ?? [:] }

    // A broken revision may borrow display metadata from the last good revision.
    // Only the current document can supply editable inspector rows.
    var inspectorProperties: [String: NoteProperty] {
        invalidFrontmatter ? [:] : header?.properties ?? [:]
    }

    var hasEmptyFrontmatter: Bool {
        !invalidFrontmatter && document.yaml.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private static func typeName(_ header: NoteHeader?) -> String {
        guard let value = header?.first("type"), !value.isEmpty else { return "Note" }
        let name = value.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
            .prefix { $0 != "|" }.trimmingCharacters(in: .whitespaces)
        return name.stem
    }

    func field(_ key: String) -> String? {
        header?.property(key)?.text
    }

    func property(_ key: String) -> NoteProperty? {
        header?.property(key)
    }

    func replacingBody(_ body: String) -> String {
        guard !document.unclosed, !body.utf8.elementsEqual(document.body.utf8) else { return source }
        return document.replacingBody(body)
    }

    func setting(_ key: String, to value: String?, kind: InspectorKind? = nil) throws -> String {
        guard let header, !invalidFrontmatter else { throw NotePropertyError.invalidHeader }
        let updated = try header.setting(key, value: value, kind: kind, in: document)
        guard !updated.utf8.elementsEqual(document.yaml.utf8) else { return source }
        return document.replacingHeader(updated)
    }

    private static func fileTitle(_ path: String) -> String {
        let stem = URL(fileURLWithPath: path).deletingPathExtension().lastPathComponent
        return stem.split { $0 == "-" || $0 == "_" }.map {
            $0.prefix(1).uppercased() + $0.dropFirst()
        }.joined(separator: " ")
    }
}

/// Keep delimiters, line breaks and BOM independent from the text the editor sees.
struct MarkdownDocument: Hashable {
    let bom: String
    let newline: String
    let body: String
    let yaml: String
    let unclosed: Bool
    private let opening: String
    private let closing: String

    init(_ source: String) {
        bom = source.first == "\u{FEFF}" ? "\u{FEFF}" : ""
        let text = source.dropFirst(bom.count)
        newline = text.first(where: \.isNewline) == "\r\n" ? "\r\n" : "\n"
        let first = Self.line(in: text)
        let starts = Self.delimiter(first)
        let remainder = text[first.endIndex...]
        guard starts, let close = Self.close(in: remainder) else {
            unclosed = starts
            opening = ""
            closing = ""
            yaml = ""
            body = String(text)
            return
        }
        unclosed = false
        opening = String(first)
        yaml = String(remainder[..<close.startIndex])
        closing = String(close)
        body = String(text[close.endIndex...])
    }

    func replacingHeader(_ content: String) -> String {
        if content.isEmpty && !Self.delimiter(Self.line(in: body[...])) { return bom + body }
        if opening.isEmpty {
            let delimiter = "---" + newline
            return bom + delimiter + content + delimiter + body
        }
        return bom + opening + content + closing + body
    }

    func replacingBody(_ text: String) -> String {
        let normalized = text.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\n", with: newline)
        let needsBreak = closing.last == "-" && !text.isEmpty
        return bom + opening + yaml + closing + (needsBreak ? newline : "") + normalized
    }

    private static func close(in header: Substring) -> Substring? {
        var rest = header
        while !rest.isEmpty {
            let candidate = line(in: rest)
            if delimiter(candidate) { return candidate }
            rest = rest[candidate.endIndex...]
        }
        return nil
    }

    private static func delimiter(_ line: Substring) -> Bool {
        line == "---" || line == "---\n" || line == "---\r\n"
    }

    private static func line(in text: Substring) -> Substring {
        guard let index = text.firstIndex(where: \.isNewline) else { return text }
        return text[...index]
    }
}
