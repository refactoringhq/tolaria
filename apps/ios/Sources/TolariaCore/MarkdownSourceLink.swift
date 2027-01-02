import Foundation

extension MarkdownLinkDraft {
    enum Mode: Hashable {
        case note, web

        func usesWiki(for draft: MarkdownLinkDraft) -> Bool {
            self == .note && (!draft.existing || draft.wiki)
        }
    }

    func edit(in text: String, label: String, destination: String) -> MarkdownEdit? {
        edit(in: text, fields: LinkFields(label: label, destination: destination))
    }

    var mode: Mode {
        let path = destination.prefix { $0 != "#" }
        return wiki || (existing && !path.contains(":")) ? .note : .web
    }

    func actionTarget(from source: String) -> String? {
        if let actionTarget { return actionTarget }
        guard !wiki, existing, mode == .note, destination.hasPrefix("../"),
              let decoded = destination.removingPercentEncoding,
              decoded.rangeOfCharacter(from: .controlCharacters) == nil,
              destination.relativeNotePaths(from: source)?.isEmpty == false else { return nil }
        return destination
    }

    func noteSuffix(current: DocumentReference? = nil, in library: Library) -> String {
        if let current, !current.suffix.isEmpty { return current.suffix }
        guard mode == .note else { return "" }
        return DocumentReference(destination, wiki: wiki ? library : nil).suffix
    }

    /// The raw editor includes the YAML header. Parse only the body, but keep
    /// token and edit offsets in the original UTF-16 coordinate space.
    static func source(_ text: String, selection: NSRange, newWikilink: Bool = false) -> Self? {
        let document = MarkdownDocument(text)
        let offset = text.utf16.count - document.body.utf16.count
        guard !document.unclosed, selection.location >= offset else { return nil }
        let tokens = MarkdownSyntax.tokens(in: document.body).map { $0.inSource(after: offset) }
        return Self(text, selection: selection, syntax: tokens, newWikilink: newWikilink)
    }
}

private extension MarkdownToken {
    func inSource(after offset: Int) -> Self {
        func shifted(_ range: NSRange) -> NSRange {
            NSRange(location: range.location + offset, length: range.length)
        }
        return Self(kind: kind, range: shifted(range), content: shifted(content), target: target)
    }
}
