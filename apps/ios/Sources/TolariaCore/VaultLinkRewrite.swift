import Foundation

/// Resolve against the old inventory, then remap both ends before computing a new relative destination.
struct VaultLinkRewrite {
    let catalog: VaultOperationCatalog
    let moved: [String: String]
    private let original: NeighborhoodLinks
    private let projected: NeighborhoodLinks

    init(catalog: VaultOperationCatalog, moved: [String: String]) {
        self.catalog = catalog
        self.moved = moved
        let notes = catalog.files.keys.compactMap(catalog.note)
        original = NeighborhoodLinks(library: Library(notes: notes), workspaceAlias: catalog.alias)
        let relocated = notes.map { note in
            guard let path = moved[note.path] else { return note }
            return Note(path: path, source: note.source, modified: note.modified)
        }
        projected = NeighborhoodLinks(library: Library(notes: relocated), workspaceAlias: catalog.alias)
    }

    func edits() throws -> [VaultRevision] {
        try original.library.notes.compactMap { note in
            let rewritten = replacingLinks(in: note)
            guard !rewritten.utf8.elementsEqual(note.source.utf8) else { return nil }
            let revised = Note(path: note.path, source: rewritten, modified: note.modified)
            guard !revised.invalidFrontmatter || note.invalidFrontmatter else { throw NotePropertyError.invalidHeader }
            return VaultRevision(note: note, content: rewritten, path: moved[note.path] ?? note.path)
        }
    }

    func replacingLinks(in note: Note) -> String {
        let source = note.source as NSString
        let quoting = LinkQuoting(note)
        let result = NSMutableString(string: note.source)
        let tokens = MarkdownSyntax.tokens(in: note.source)
        let links = tokens.filter { $0.kind == .link } + unlabeledMedia(note, excluding: tokens)
        for token in links.sorted(by: { $0.range.location > $1.range.location }) {
            guard let target = token.target, !escaped(token.range.location, source) else { continue }
            if token.isWikilink(in: source) {
                let range = NSRange(location: token.range.location + 2, length: target.utf16.count)
                let raw = quoting.decode(target, at: range.location)
                guard let replacement = wikilink(raw, from: note) else { continue }
                result.replaceCharacters(in: range, with: quoting.encode(replacement, at: range.location))
            } else if let path = MarkdownPath(token, quoting: quoting), let next = relocated(path, from: note) {
                result.replaceCharacters(in: path.range, with: quoting.encode(next, at: path.range.location))
            }
        }
        return result as String
    }

    // The editor's visible-label tokenizer intentionally omits empty image descriptions.
    private func unlabeledMedia(_ note: Note, excluding tokens: [MarkdownToken]) -> [MarkdownToken] {
        let pattern = #"\[\]\(((?:[^()\r\n]|\([^()\r\n]*\))+)\)"#
        guard let expression = try? NSRegularExpression(pattern: pattern) else { return [] }
        let source = note.source as NSString
        let full = NSRange(location: 0, length: source.length)
        let blocked = tokens.filter { [.code, .fence, .link].contains($0.kind) }
        return expression.matches(in: note.source, range: full).compactMap { match in
            guard !blocked.contains(where: { NSIntersectionRange($0.range, match.range).length > 0 }) else {
                return nil
            }
            let target = match.range(at: 1)
            let destination = source.substring(with: target)
            return MarkdownToken(kind: .link, range: match.range, content: target, target: destination)
        }
    }

    private func escaped(_ offset: Int, _ source: NSString) -> Bool {
        var index = offset
        while index > 0, source.character(at: index - 1) == 92 { index -= 1 }
        return (offset - index) % 2 != 0
    }

    private func wikilink(_ raw: String, from note: Note) -> String? {
        let relative = raw.trimmingCharacters(in: .whitespaces).isExplicitRelative
        let stem = raw.prefix { $0 != "#" && !(relative && $0 == "?") }
        let name = stem.trimmingCharacters(in: .whitespaces)
        if relative {
            return relativeWiki(name, from: note).map { $0 + raw.dropFirst(stem.count) }
        }
        guard !name.isEmpty, let old = wikiSource(name),
              let target = wikiDestination(old) else { return nil }
        return target + String(raw.dropFirst(stem.count))
    }

    private func relativeWiki(_ name: String, from note: Note) -> String? {
        guard let old = original.bodyTarget(name, from: note.path)?.path ?? resolvedFile(name, from: note),
              moved[old] != nil || moved[note.path] != nil else { return nil }
        let destination = moved[old] ?? old
        let path = relativePath(destination, from: note).escapedWikiPath
        let explicit = path.isExplicitRelative ? path : "./" + path
        let origin = moved[note.path] ?? note.path
        guard !name.isMarkdownPath, destination.isMarkdownPath,
              projected.bodyTarget(explicit.stem, from: origin)?.path == destination else { return explicit }
        return explicit.stem
    }

    private typealias WikiSource = (path: String, prefix: String)

    private func wikiSource(_ name: String) -> WikiSource? {
        if catalog.files[name] != nil { return (name, "") }
        if let direct = original.library.resolve(name) { return (direct.path, "") }
        guard original.library.referenceCandidates(name).isEmpty else { return nil }
        let local = original.localPath(name)
        let prefix = String(name.dropLast(local.count))
        if let asset = catalog.files[local] { return (asset.path, prefix) }
        guard let resolved = original.resolve(name) else { return nil }
        return (resolved.path, prefix)
    }

    private func wikiDestination(_ old: WikiSource) -> String? {
        guard let path = moved[old.path] else { return nil }
        if projected.library[path] != nil { return projected.reference(to: path, prefix: old.prefix) }
        let scoped = old.prefix + path
        if catalog.files[scoped] != nil || projected.resolve(scoped) != nil { return path }
        return scoped
    }

    private func resolvedFile(_ encoded: String, from note: Note) -> String? {
        if encoded.hasPrefix("/"), let path = encoded.removingPercentEncoding,
           let absolute = absolute(path, from: note), catalog.files[absolute] != nil { return absolute }
        return AssetReference.candidates(for: encoded, from: note.path).first { catalog.files[$0] != nil }
    }

    private func relocated(_ link: MarkdownPath, from note: Note) -> String? {
        guard let old = resolvedFile(link.encoded, from: note) else { return nil }
        let path = link.decoded
        let destination = moved[old] ?? old
        let newOrigin = moved[note.path] ?? note.path
        guard destination != old || newOrigin != note.path else { return nil }
        if path.hasPrefix("attachments/"), destination == path { return nil }
        let relative = path.hasPrefix("/") ? "/" + destination : relativePath(destination, from: note)
        guard relative != path else { return nil }
        let allowed = CharacterSet.urlPathAllowed.subtracting(CharacterSet(charactersIn: "()#?%"))
        return relative.addingPercentEncoding(withAllowedCharacters: allowed)
    }

    private func absolute(_ path: String, from note: Note) -> String? {
        var parts = path.hasPrefix("/") ? [] : Array(note.path.split(separator: "/").dropLast())
        for part in path.split(separator: "/") where part != "." {
            if part == ".." {
                guard parts.popLast() != nil else { return nil }
            } else {
                parts.append(part)
            }
        }
        return parts.joined(separator: "/")
    }

    private func relativePath(_ target: String, from note: Note) -> String {
        let origin = moved[note.path] ?? note.path
        var source = origin.split(separator: "/").dropLast()
        var path = target.split(separator: "/")[...]
        while let first = source.first, path.first == first {
            source.removeFirst()
            path.removeFirst()
        }
        let relative = String(repeating: "../", count: source.count) + path.joined(separator: "/")
        if origin.contains("/"), relative.hasPrefix("attachments/") { return "./" + relative }
        return relative
    }
}

private extension String {
    var isExplicitRelative: Bool { hasPrefix("./") || hasPrefix("../") }

    // Keep spaces and Unicode legible while protecting the path from wiki
    // markup and the percent-decoding performed by relative navigation.
    var escapedWikiPath: String {
        replacingOccurrences(of: "%", with: "%25")
            .replacingOccurrences(of: "#", with: "%23")
            .replacingOccurrences(of: "?", with: "%3F")
            .replacingOccurrences(of: "|", with: "%7C")
            .replacingOccurrences(of: "[", with: "%5B")
            .replacingOccurrences(of: "]", with: "%5D")
    }
}

/// Replace just the path in the source token, preserving any brackets,
/// query, fragment, title and the surrounding YAML quoting.
private struct MarkdownPath {
    let range: NSRange
    let encoded: String
    let decoded: String

    init?(_ token: MarkdownToken, quoting: LinkQuoting) {
        guard let raw = token.target else { return nil }
        let start = NSMaxRange(token.range) - 1 - raw.utf16.count
        let target = ReadingImage.destination(quoting.decode(raw, at: start))
        let stem = String(target.prefix { $0 != "#" && $0 != "?" })
        let original = quoting.encode(stem, at: start)
        guard !stem.isEmpty, !stem.hasPrefix("//"), let path = stem.removingPercentEncoding,
              let span = raw.range(of: original, options: .literal) else { return nil }
        range = NSRange(location: start + span.lowerBound.utf16Offset(in: raw), length: original.utf16.count)
        encoded = stem
        decoded = path
    }
}
