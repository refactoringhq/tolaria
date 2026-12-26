import Foundation

/// A link sheet can only change the precise source revision and UTF-16 range that opened it.
struct MarkdownLinkDraft {
    private let snapshot: String
    private let originalTarget: String?
    let range: NSRange
    let label: String
    let destination: String
    let wiki: Bool
    var existing: Bool { originalTarget != nil }
    var actionTarget: String? { normalized(MarkdownLinkTarget(target: destination)) }

    static func opens(focused: Bool, command: Bool) -> Bool { !focused || command }

    init?(_ source: String, selection: NSRange, syntax: [MarkdownToken]? = nil) {
        guard let span = Range(selection, in: source),
              !source[span].contains(where: \.isNewline) else { return nil }
        let tokens = (syntax ?? MarkdownSyntax.tokens(in: source)).filter { Self.intersects($0, selection) }
        guard !tokens.contains(where: { $0.kind == .code || $0.kind == .fence }) else { return nil }
        snapshot = source
        guard let link = tokens.first(where: { $0.kind == .link }), let target = link.target else {
            guard source[..<span.lowerBound].last != "!" else { return nil }
            originalTarget = nil
            label = String(source[span])
            destination = ""
            wiki = false
            range = selection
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
        if wiki {
            label = source[outer].contains("|") ? String(source[inner]) : ""
        } else {
            label = MarkdownLinkLabel(raw: String(source[inner])).decoded
        }
    }

    private static func intersects(_ token: MarkdownToken, _ range: NSRange) -> Bool {
        if range.length > 0 { return NSIntersectionRange(token.range, range).length > 0 }
        return range.location >= token.range.location && range.location < NSMaxRange(token.range)
    }

    func matches(_ text: String) -> Bool { snapshot.utf8.elementsEqual(text.utf8) }

    func edit(in text: String, label: String, destination: String) -> MarkdownEdit? {
        guard matches(text), !label.contains(where: \.isNewline), !label.contains("\0") else { return nil }
        let trimmed = destination.trimmingCharacters(in: .whitespaces)
        guard let normalized = normalized(MarkdownLinkTarget(target: trimmed)) else { return nil }
        let fields = LinkFields(label: label, destination: normalized)
        let draft = wiki ? wikiEdit(fields) : externalEdit(fields)
        guard let draft, let span = Range(range, in: text),
              !text[span].utf8.elementsEqual(draft.replacement.utf8) else { return nil }
        return draft
    }

    func unlink(in text: String) -> MarkdownEdit? {
        guard existing, matches(text) else { return nil }
        let plain = label.isEmpty ? destination : label
        return MarkdownEdit(range, plain, selecting: NSRange(location: 0, length: plain.utf16.count))
    }

    private func normalized(_ target: MarkdownLinkTarget) -> String? {
        if wiki { return target.local }
        let local = existing && !destination.contains(":")
        if local, !target.target.contains(":") { return target.local }
        return target.external
    }

    private struct LinkFields {
        let label: String
        let destination: String
    }

    private func wikiEdit(_ fields: LinkFields) -> MarkdownEdit? {
        let (label, target) = (fields.label, fields.destination)
        guard !label.contains(where: { "[]|".contains($0) }) else { return nil }
        let suffix = label.isEmpty ? "" : "|" + label
        let text = "[[" + target + suffix + "]]"
        return MarkdownEdit(range, text, selecting: NSRange(location: 2, length: target.utf16.count))
    }

    private func externalEdit(_ fields: LinkFields) -> MarkdownEdit? {
        let visible = MarkdownLinkLabel(raw: fields.label.isEmpty ? fields.destination : fields.label).escaped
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
