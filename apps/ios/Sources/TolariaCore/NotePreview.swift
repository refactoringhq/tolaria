import Foundation

struct NotePreview {
    let heading: String?
    let snippet: String
    let links: [String]

    init(_ body: String) {
        let lines = Self.lines(in: body)
        heading = lines.first.flatMap(Self.title)
        let fallback = lines.first { !Self.opensCodeBlock($0) }
        let line = lines.first(where: Self.preferred) ?? fallback ?? ""
        snippet = Self.summary(line)
        var scan = LinkScan()
        for line in lines { scan.read(line) }
        links = scan.targets.sorted()
    }

    fileprivate static func lines(in body: String) -> [String] {
        body.split(whereSeparator: \.isNewline).map {
            $0.trimmingCharacters(in: .whitespaces)
        }.filter { !$0.isEmpty }
    }

    fileprivate static func summary(_ line: String) -> String {
        let text = stripMarkdown(stripMarkers(line))
        return text.count > 160 ? String(text.prefix(160)).trimmingCharacters(in: .whitespaces) + "..." : text
    }

    fileprivate static func title(_ line: String) -> String? {
        guard line.first == "#", line.dropFirst().first?.isWhitespace == true else { return nil }
        return stripMarkdown(String(line.dropFirst()))
    }

    private static func opensCodeBlock(_ line: String) -> Bool {
        line.hasPrefix("```") && !line.drop(while: { $0 == "`" }).contains("`")
    }

    fileprivate static func preferred(_ line: String) -> Bool {
        guard !line.hasPrefix("#"), !opensCodeBlock(line) else { return false }
        return line.count < 3 || !line.allSatisfy { "-*_".contains($0) }
    }

    private static func stripMarkers(_ line: String) -> String {
        line.replacingOccurrences(of: #"^[\s>*-]+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^\[[ xX]\]\s+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"^\d+[.)]\s+"#, with: "", options: .regularExpression)
    }

    private static func stripMarkdown(_ line: String) -> String {
        line.replacingOccurrences(of: #"\[\[[^\]|]+\|([^\]]+)\]\]"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: #"\[\[([^\]]+)\]\]"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: #"\[([^\]]+)\]\([^)]+\)"#, with: "$1", options: .regularExpression)
            .replacingOccurrences(of: "[*_>#~`]", with: "", options: .regularExpression)
            .split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }
}

private struct LinkScan {
    private static let pattern = try? NSRegularExpression(pattern: #"\[\[([^\]|]+)(?:\|[^\]]+)?\]\]"#)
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
        guard let draft else {
            title = note.title
            snippet = note.snippet
            return
        }
        // Only the visible editor row follows input. Never scan a whole document for
        // links or parse its frontmatter on every keystroke.
        let excerpt = draft.prefix(1_024)
        let lines = NotePreview.lines(in: String(excerpt))
        let heading = lines.first.flatMap(NotePreview.title)
        title = heading ?? note.field("title") ?? placeholder ?? note.title
        if let line = lines.first(where: NotePreview.preferred) {
            snippet = NotePreview.summary(line)
        } else {
            snippet = excerpt.endIndex == draft.endIndex ? "" : note.snippet
        }
    }
}
