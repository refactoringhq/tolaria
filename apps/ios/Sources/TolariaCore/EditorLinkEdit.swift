import Foundation

/// A visible selection can cross a hidden link destination. Keep the unselected
/// part of each boundary label linked and place the caret after the inserted text.
struct EditorLinkEdit {
    private let text: String
    private let tokens: [MarkdownToken]
    private var source: NSString { text as NSString }

    static func adjusted(_ range: NSRange, inserting value: String, in text: String,
                         tokens: [MarkdownToken]) -> MarkdownEdit? {
        guard Range(range, in: text) != nil else { return nil }
        let context = EditorLinkEdit(text: text, tokens: tokens)
        guard let edit = context.imageEdit(range, value) ?? context.labelEdit(range, value) else { return nil }
        guard text.contains("|") else { return edit }
        let tables = TableSearchSurface(text, rich: true)
        let original = MarkdownEdit(range, context.source.substring(with: range))
        return tables.checked(edit, in: text, changes: [edit]) ?? original
    }

    private func imageEdit(_ range: NSRange, _ value: String) -> MarkdownEdit? {
        guard text.contains("![](") else { return nil }
        for item in MarkdownPictures(in: text, syntax: tokens).items where item.image.alt.isEmpty {
            let picture = item.range
            guard touches(picture, selection: range) else { continue }
            if value.isEmpty && NSMaxRange(range) >= NSMaxRange(picture) {
                let selection = NSUnionRange(picture, range)
                return labelEdit(selection, value) ?? MarkdownEdit(selection, "")
            }
            if range.location <= picture.location && NSMaxRange(range) >= NSMaxRange(picture) { return nil }
            return MarkdownEdit(NSRange(location: NSMaxRange(picture), length: 0), "")
        }
        return nil
    }

    private func touches(_ picture: NSRange, selection: NSRange) -> Bool {
        if selection.length > 0 { return NSIntersectionRange(picture, selection).length > 0 }
        return selection.location > picture.location && selection.location < NSMaxRange(picture)
    }

    private func labelEdit(_ range: NSRange, _ value: String) -> MarkdownEdit? {
        var whole = range
        var left = ""
        var right = ""
        for link in tokens where link.kind == .link {
            guard NSMaxRange(link.range) <= source.length else { continue }
            if link.containsSelection(range) {
                return within(link, range, value)
            }
            guard NSIntersectionRange(link.range, range).length > 0 else { continue }
            let start = link.content.location
            let end = NSMaxRange(link.content)
            if range.location > start {
                left = fragment(link, start..<min(range.location, end))
            }
            if NSMaxRange(range) < end {
                right = fragment(link, max(start, NSMaxRange(range))..<end)
            }
            whole = NSUnionRange(whole, link.range)
        }
        guard whole != range else { return nil }
        let caret = NSRange(location: left.utf16.count + value.utf16.count, length: 0)
        return MarkdownEdit(whole, left + value + right, selecting: caret)
    }

    private func within(_ link: MarkdownToken, _ range: NSRange, _ value: String) -> MarkdownEdit? {
        let selection = value.isEmpty ? includingEscape(range, in: link) : range
        if selection == link.content && value.isEmpty {
            return MarkdownEdit(link.picture(in: text, tokens: tokens) ?? link.range, "")
        }
        if selection != range { return MarkdownEdit(selection, "") }
        let surface = LinkSearchSurface([link], in: text)
        guard let encoded = surface.encoded(value, at: link.content.location) else {
            return split(link, range, value)
        }
        if link.isBare(in: text) { return alias(link, range, encoded) }
        return encoded == value ? nil : MarkdownEdit(range, encoded)
    }

    private func includingEscape(_ range: NSRange, in link: MarkdownToken) -> NSRange {
        guard range.length == 1, range.location > link.content.location,
              ["[", "]", "\\"].contains(source.substring(with: range)),
              !link.isWikilink(in: source) else { return range }
        var start = range.location
        while start > link.content.location && source.character(at: start - 1) == 92 { start -= 1 }
        guard (range.location - start) % 2 == 1 else { return range }
        return NSRange(location: range.location - 1, length: 2)
    }

    private func split(_ link: MarkdownToken, _ range: NSRange, _ value: String) -> MarkdownEdit {
        let left = fragment(link, link.content.location..<range.location)
        let right = fragment(link, NSMaxRange(range)..<NSMaxRange(link.content))
        let caret = NSRange(location: left.utf16.count + value.utf16.count, length: 0)
        return MarkdownEdit(link.range, left + value + right, selecting: caret)
    }

    private func alias(_ link: MarkdownToken, _ range: NSRange, _ encoded: String) -> MarkdownEdit {
        let prefix = source.substring(with: link.content) + separator(link)
        let before = NSRange(location: link.content.location, length: range.location - link.content.location)
        let updated = prefix + (text as NSString).substring(with: before) + encoded
        return MarkdownEdit(NSUnionRange(before, range), updated)
    }

    private func separator(_ link: MarkdownToken) -> String {
        guard text.contains("|") else { return "|" }
        return TableSearchSurface(text, rich: true).encoded("|", at: link.content.location)
    }

    private func fragment(_ link: MarkdownToken, _ label: Range<Int>) -> String {
        guard !label.isEmpty else { return "" }
        let start = link.range.location
        let end = NSMaxRange(link.range)
        let prefix = source.substring(with: NSRange(start..<link.content.location))
        let suffix = source.substring(with: NSRange(NSMaxRange(link.content)..<end))
        let bare = link.isBare(in: text)
        let target = bare ? source.substring(with: link.content) + separator(link) : ""
        return prefix + target + source.substring(with: NSRange(label)) + suffix
    }
}
