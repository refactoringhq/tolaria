import Foundation

/// A bare wikilink shares its visible text with its destination. On the first
/// change to that text, keep the target and turn the edited text into a label.
struct LinkSearchSurface {
    private let bare: [MarkdownToken]
    private var wikiLabels = IndexSet()
    private var regularLabels = IndexSet()

    init(_ tokens: [MarkdownToken], in source: String) {
        let file = source as NSString
        var unaliased = [MarkdownToken]()
        for token in tokens where token.kind == .link {
            let label = token.content.location..<NSMaxRange(token.content)
            if token.isWikilink(in: file) {
                wikiLabels.insert(integersIn: label)
                if label.lowerBound == token.range.location + 2 { unaliased.append(token) }
            } else {
                regularLabels.insert(integersIn: label)
            }
        }
        bare = unaliased.sorted { $0.range.location < $1.range.location }
    }

    func encoded(_ value: String, at position: Int) -> String? {
        let wiki = wikiLabels.contains(position)
        guard wiki || regularLabels.contains(position) else { return value }
        guard !value.contains("`"), !value.contains(where: \.isNewline) else { return nil }
        if wiki { return value.contains("]") ? nil : value }
        return MarkdownLinkLabel(raw: value).escaped
    }

    func preservingTargets(_ edits: [MarkdownEdit], in source: String, tables: TableSearchSurface) -> [MarkdownEdit] {
        guard !bare.isEmpty else { return edits }
        let file = source as NSString
        var pending = bare[...]
        var result: [MarkdownEdit] = []
        // Consume edits from the left so repeated hits in one label create only one alias.
        for change in edits.reversed() {
            if file.substring(with: change.range).utf8.elementsEqual(change.replacement.utf8) { continue }
            let links = pending.prefix { $0.content.location < NSMaxRange(change.range) }
            let adjusted = links.reduce(change) { edit, link in
                guard NSMaxRange(link.content) > change.range.location else { return edit }
                let pipe = tables.encoded("|", at: link.content.location)
                return link.preservingTarget(in: edit, source: file, separator: pipe)
            }
            pending.removeFirst(links.count)
            result.append(adjusted)
        }
        return result.isEmpty ? edits : result.reversed()
    }
}

private extension MarkdownToken {
    func preservingTarget(in edit: MarkdownEdit, source: NSString, separator: String) -> MarkdownEdit {
        let prefix = source.substring(with: content) + separator
        if edit.range.location < content.location {
            // A match starting outside the link can consume its opening punctuation.
            // A retained opening is the last gap in the replacement. Whole deletions
            // and fully consumed links have no surviving label.
            guard NSMaxRange(edit.range) < NSMaxRange(content) else { return edit }
            return MarkdownEdit(edit.range, edit.replacement + prefix)
        }
        let left = NSRange(location: content.location, length: edit.range.location - content.location)
        let updated = prefix + source.substring(with: left) + edit.replacement
        return MarkdownEdit(NSUnionRange(left, edit.range), updated)
    }
}
