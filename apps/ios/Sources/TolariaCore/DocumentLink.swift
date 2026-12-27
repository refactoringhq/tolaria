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
    // nil means a normal vault reference. An empty list means an explicit
    // relative path that cannot name a note inside this vault.
    func relativeNotePaths(from source: String) -> [String]? {
        guard hasPrefix("./") || hasPrefix("../") else { return nil }
        return AssetReference.candidates(for: self, from: source).flatMap { path -> [String] in
            if path.isMarkdownPath { return [path] }
            guard (path as NSString).pathExtension.isEmpty else { return [] }
            return [path + ".md", path + ".markdown"]
        }
    }

    func navigationTarget(wiki: Bool) -> String {
        guard wiki, !hasPrefix("./"), !hasPrefix("../") else { return self }
        return "[[" + self + "]]"
    }
}

extension NeighborhoodLinks {
    func bodyCandidates(_ target: String, from source: String) -> [Note] {
        guard let paths = target.relativeNotePaths(from: source) else { return candidates(target) }
        return firstNote(in: paths).map { [$0] } ?? []
    }

    func bodyTarget(_ target: String, from source: String) -> Note? {
        guard let paths = target.relativeNotePaths(from: source) else { return resolve(target) }
        return firstNote(in: paths)
    }

    private func firstNote(in paths: [String]) -> Note? {
        paths.lazy.compactMap { self.library[$0] }.first
    }

    /// Explicit relative paths must never fall back to an unrelated title.
    func resolveDocument(_ link: String, from source: String) -> Note? {
        if let paths = link.relativeNotePaths(from: source) { return firstNote(in: paths) }
        if link.hasPrefix("[[") { return resolve(link) }
        let paths = AssetReference.candidates(for: link, from: source)
        for path in paths where path.isMarkdownPath {
            if let note = library[path] { return note }
        }
        return resolve(link)
    }
}
