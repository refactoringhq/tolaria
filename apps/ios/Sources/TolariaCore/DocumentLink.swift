import Foundation

extension MarkdownToken {
    func isWikilink(in text: NSString) -> Bool {
        guard kind == .link, range.length >= 4, NSMaxRange(range) <= text.length else { return false }
        return text.substring(with: NSRange(location: range.location, length: 2)) == "[["
    }
}

/// Preserve link syntax for navigation only. Copy and share keep the actual
/// destination. Explicit relative wikilinks use the same path rules as Markdown.
extension String {
    func navigationTarget(wiki: Bool) -> String {
        guard wiki, !hasPrefix("./"), !hasPrefix("../") else { return self }
        return "[[" + self + "]]"
    }
}

extension NeighborhoodLinks {
    /// Explicit relative paths must never fall back to an unrelated title.
    func resolveDocument(_ link: String, from source: String) -> Note? {
        if link.hasPrefix("[[") { return resolve(link) }
        let paths = AssetReference.candidates(for: link, from: source)
        for path in paths where path.isMarkdownPath {
            if let note = library[path] { return note }
        }
        guard !link.hasPrefix("./"), !link.hasPrefix("../") else { return nil }
        return resolve(link)
    }
}
