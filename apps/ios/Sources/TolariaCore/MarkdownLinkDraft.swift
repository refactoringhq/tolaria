import Foundation

/// A link sheet can only change the precise source revision and UTF-16 range that opened it.
struct MarkdownLinkDraft {
    private let snapshot: String
    private let originalTarget: String?
    private let tables: TableSearchSurface
    let range: NSRange
    let label: String
    let destination: String
    let wiki: Bool
    var existing: Bool { originalTarget != nil }
    var actionTarget: String? { normalized(MarkdownLinkTarget(target: destination)) }

    static func opens(command: Bool, control: Bool) -> Bool { command || control }

    init?(_ source: String, replacingSlash edit: MarkdownEdit, at caret: NSRange, syntax: [MarkdownToken]? = nil) {
        // Keep the command in the snapshot until Save. The following token may be a link or inline code.
        guard let match = MarkdownCompletion(in: source, selection: caret, syntax: syntax),
              let span = match.slashRange,
              MarkdownSlashCommand.linkToNote.edit(in: source, range: span) == edit else { return nil }
        let surface = TableSearchSurface(source, rich: true)
        guard surface.linkSelection(edit.range) == edit.range else { return nil }
        snapshot = source
        tables = surface
        range = edit.range
        originalTarget = nil
        label = ""
        destination = ""
        wiki = true
    }

    init?(_ source: String, selection: NSRange, syntax: [MarkdownToken]? = nil, newWikilink: Bool = false) {
        guard let span = Range(selection, in: source),
              !source[span].contains(where: \.isNewline) else { return nil }
        let tokens = (syntax ?? MarkdownSyntax.tokens(in: source)).filter {
            Self.intersects($0, selection, newWikilink: newWikilink)
        }
        guard !tokens.contains(where: { $0.kind == .code || $0.kind == .fence }) else { return nil }
        snapshot = source
        let surface = TableSearchSurface(source, rich: true)
        tables = surface
        guard let link = tokens.first(where: { $0.kind == .link }), let target = link.target else {
            guard let adjusted = surface.linkSelection(selection), let selected = Range(adjusted, in: source),
                  source[..<selected.lowerBound].last != "!" else { return nil }
            originalTarget = nil
            label = surface.decodedLabel(String(source[selected]), at: adjusted.location)
            destination = ""
            wiki = newWikilink
            range = adjusted
            return
        }
        guard let outer = Range(link.range, in: source), let inner = Range(link.content, in: source),
              !source[outer].hasPrefix("[!["),
              source[..<outer.lowerBound].last != "!", selection.location >= link.range.location,
              NSMaxRange(selection) <= NSMaxRange(link.range) else { return nil }
        range = link.range
        originalTarget = target
        wiki = source[outer].hasPrefix("[[")
        destination = wiki ? target : ReadingImage.destination(target)
        let raw = surface.decodedLabel(String(source[inner]), at: link.content.location)
        if wiki {
            label = source[outer].contains("|") ? raw : ""
        } else {
            label = MarkdownLinkLabel(raw: raw).decoded
        }
    }

    private static func intersects(_ token: MarkdownToken, _ range: NSRange, newWikilink: Bool) -> Bool {
        if range.length > 0 { return NSIntersectionRange(token.range, range).length > 0 }
        // A new insertion at the start of a link must not edit that neighbor.
        if newWikilink, token.kind == .link, range.location == token.range.location { return false }
        return NSLocationInRange(range.location, token.range)
    }

    func matches(_ text: String) -> Bool { snapshot.utf8.elementsEqual(text.utf8) }

    // Validate the fields while typing. Reparse table borders only when applying the change.
    func canEdit(_ fields: LinkFields) -> Bool {
        proposedEdit(fields) != nil
    }

    func edit(in text: String, label: String, destination: String) -> MarkdownEdit? {
        let fields = LinkFields(label: label, destination: destination)
        guard matches(text), let draft = proposedEdit(fields) else { return nil }
        return tables.checked(draft, in: text, changes: [draft])
    }

    private func proposedEdit(_ input: LinkFields) -> MarkdownEdit? {
        guard !input.label.contains(where: \.isNewline), !input.label.contains("\0") else { return nil }
        let trimmed = input.destination.trimmingCharacters(in: .whitespaces)
        guard let normalized = normalized(MarkdownLinkTarget(target: trimmed)) else { return nil }
        let fields = LinkFields(label: input.label, destination: normalized)
        let draft = wiki ? wikiEdit(fields) : externalEdit(fields)
        guard let draft, let span = Range(range, in: snapshot),
              !snapshot[span].utf8.elementsEqual(draft.replacement.utf8) else { return nil }
        return draft
    }

    func unlink(in text: String) -> MarkdownEdit? {
        guard existing, matches(text) else { return nil }
        let plain = tables.encoded(label.isEmpty ? destination : label, at: range.location)
        let edit = MarkdownEdit(range, plain, selecting: NSRange(location: 0, length: plain.utf16.count))
        return tables.checked(edit, in: text, changes: [edit])
    }

    private func normalized(_ target: MarkdownLinkTarget) -> String? {
        if wiki { return target.local }
        let local = existing && !destination.contains(":")
        if local, !target.target.contains(":") { return target.local }
        return target.external
    }

    struct LinkFields {
        let label: String
        let destination: String
    }

    private func wikiEdit(_ fields: LinkFields) -> MarkdownEdit? {
        let (label, target) = (fields.label, fields.destination)
        guard !label.contains(where: { "[]".contains($0) }),
              !label.contains("|") || tables.positions.contains(range.location) else { return nil }
        let suffix = label.isEmpty ? "" : tables.encoded("|" + label, at: range.location)
        let text = "[[" + target + suffix + "]]"
        return MarkdownEdit(range, text, selecting: NSRange(location: 2, length: target.utf16.count))
    }

    private func externalEdit(_ fields: LinkFields) -> MarkdownEdit? {
        let escaped = MarkdownLinkLabel(raw: fields.label.isEmpty ? fields.destination : fields.label).escaped
        let visible = tables.encoded(escaped, at: tables.insertionPosition(range))
        let replacement = "[" + visible + "](" + formatted(fields) + ")"
        let tokens = MarkdownSyntax.tokens(in: replacement)
        guard tokens.contains(where: { $0.kind == .link && $0.range.length == replacement.utf16.count }) else {
            return nil
        }
        return MarkdownEdit(range, replacement, selecting: NSRange(location: 1, length: visible.utf16.count))
    }

    private func formatted(_ fields: LinkFields) -> String {
        let target = fields.destination
        guard let originalTarget, !destination.isEmpty, let old = originalTarget.range(of: destination) else {
            return target
        }
        let wrap = target.contains(" ") && !originalTarget.hasPrefix("<")
        return originalTarget.replacingCharacters(in: old, with: wrap ? "<" + target + ">" : target)
    }
}

private extension TableSearchSurface {
    func insertionPosition(_ range: NSRange) -> Int {
        // A caret just past the last character can still belong to the final cell.
        if range.length == 0, range.location > 0, !positions.contains(range.location) {
            return range.location - 1
        }
        return range.location
    }

    func linkSelection(_ selection: NSRange) -> NSRange? {
        let end = NSMaxRange(selection)
        guard start(includingEscapeAt: end) == end else { return nil }
        // The search surface masks table separators with line breaks.
        if !positions.isEmpty, (text as NSString).substring(with: selection).contains("\n") { return nil }
        return NSRange(start(includingEscapeAt: selection.location)..<end)
    }

    func decodedLabel(_ raw: String, at position: Int) -> String {
        positions.contains(position) ? raw.replacingOccurrences(of: "\\|", with: "|") : raw
    }
}

struct MarkdownLinkLabel {
    let raw: String

    var escaped: String {
        raw.replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "[", with: "\\[").replacingOccurrences(of: "]", with: "\\]")
    }

    var decoded: String {
        raw.replacingOccurrences(of: #"\\([\[\]\\])"#, with: "$1", options: .regularExpression)
    }
}

extension URL {
    /// Only hand ordinary numbers to the system. Reject dial commands even when percent-encoded.
    var isTelephoneLink: Bool {
        guard scheme?.lowercased() == "tel",
              let number = String(absoluteString.dropFirst("tel:".count)).removingPercentEncoding else { return false }
        let body = number.hasPrefix("+") ? number.dropFirst() : number[...]
        let digits = "0123456789"
        return body.contains { digits.contains($0) } && body.allSatisfy { "0123456789 ()-.".contains($0) }
    }
}

private struct MarkdownLinkTarget {
    let target: String

    var local: String? {
        guard !target.contains(where: { "[]|<>".contains($0) }), safe else { return nil }
        let decoded = target.removingPercentEncoding ?? target
        guard !decoded.contains(":"), !decoded.hasPrefix("/") else { return nil }
        let path = decoded.hasPrefix("./") ? String(decoded.dropFirst(2)) : decoded
        guard NoteLink(vault: "link", path: path) != nil else { return nil }
        return target
    }

    var external: String? {
        guard !target.contains(where: \.isWhitespace), safe else { return nil }
        let bare = !target.contains(":")
        let proposed = bare ? "https://" + target : target
        guard let url = URLComponents(string: proposed, encodingInvalidCharacters: false),
              url.user == nil, url.password == nil, let scheme = url.scheme?.lowercased() else { return nil }
        switch scheme {
        case "http", "https":
            guard let host = url.host, !host.isEmpty else { return nil }
            if bare && !validDomain(url) { return nil }
            return proposed
        case "mailto": return url.path.contains("@") ? proposed : nil
        case "tel": return url.url?.isTelephoneLink == true ? proposed : nil
        case "tolaria": return url.url.flatMap(NoteLink.init(url:)) == nil ? nil : proposed
        default: return nil
        }
    }

    private func validDomain(_ url: URLComponents) -> Bool {
        guard let host = url.host else { return false }
        let labels = host.split(separator: ".", omittingEmptySubsequences: false)
        guard labels.count > 1, let suffix = labels.last, suffix.count > 1 else { return false }
        return !labels.contains(where: \.isEmpty)
    }

    private var safe: Bool {
        guard !target.isEmpty, !target.contains("\\") else { return false }
        let value = target.removingPercentEncoding ?? target
        return value.rangeOfCharacter(from: .controlCharacters) == nil
    }
}
