import Foundation

/// Resolve against the old inventory, then remap both ends before computing a new relative destination.
struct VaultLinkRewrite {
    private let filePaths: Set<String>
    private let projectedPaths: Set<String>
    let moved: [String: String]
    private let original: NeighborhoodLinks
    private let projected: NeighborhoodLinks

    init(catalog: VaultOperationCatalog, moved: [String: String]) {
        let notes = catalog.files.keys.compactMap(catalog.note)
        self.init(library: Library(notes: notes), filePaths: Set(catalog.files.keys),
                  alias: catalog.alias, moved: moved)
    }

    init(library: Library, filePaths: Set<String>, alias: String?, moved: [String: String]) {
        self.filePaths = filePaths
        projectedPaths = Set(filePaths.map { moved[$0] ?? $0 })
        self.moved = moved
        original = NeighborhoodLinks(library: library, workspaceAlias: alias)
        let relocated = library.notes.map { note in
            guard let path = moved[note.path] else { return note }
            return Note(path: path, source: note.source, modified: note.modified)
        }
        projected = NeighborhoodLinks(library: Library(notes: relocated), workspaceAlias: alias)
    }

    func edits() throws -> [VaultRevision] {
        try original.library.notes.compactMap { note in
            try Task.checkCancellation()
            let rewritten = try replacingLinks(in: note)
            guard !rewritten.utf8.elementsEqual(note.source.utf8) else { return nil }
            let revised = Note(path: note.path, source: rewritten, modified: note.modified)
            guard !revised.invalidFrontmatter || note.invalidFrontmatter else { throw NotePropertyError.invalidHeader }
            return VaultRevision(note: note, content: rewritten, path: moved[note.path] ?? note.path)
        }
    }

    func replacingLinks(in note: Note) throws -> String {
        let source = note.source as NSString
        let quoting = LinkQuoting(note)
        let result = NSMutableString(string: note.source)
        let tokens = MarkdownSyntax.tokens(in: note.source)
        var replacements = [Int: String]()
        let links = tokens.filter { $0.kind == .link } + unlabeledMedia(note, excluding: tokens)
        for token in links.sorted(by: { $0.range.location > $1.range.location }) {
            guard let target = token.target, !escaped(token.range.location, source) else { continue }
            if token.isWikilink(in: source) {
                let range = NSRange(location: token.range.location + 2, length: target.utf16.count)
                let raw = quoting.decode(target, at: range.location)
                guard let replacement = try wikilink(raw, from: note) else { continue }
                let encoded = quoting.encode(replacement, at: range.location)
                replacements[token.range.location] = encoded
                result.replaceCharacters(in: range, with: encoded)
            } else if let path = MarkdownPath(token, quoting: quoting, source: source),
                      let next = try relocated(path, from: note) {
                result.replaceCharacters(in: path.range, with: quoting.encode(next, at: path.range.location))
            }
        }
        try validateWikiTokens(replacements, tokens: tokens, source: source, result: result)
        return result as String
    }

    // Validate the actual serialized tokens, including table aliases and YAML quoting.
    private func validateWikiTokens(_ replacements: [Int: String], tokens: [MarkdownToken],
                                    source: NSString, result: NSString) throws {
        guard !replacements.isEmpty else { return }
        let expected = tokens.filter { $0.isWikilink(in: source) }.compactMap { token in
            replacements[token.range.location] ?? token.target
        }
        let actual = MarkdownSyntax.tokens(in: result as String).filter { $0.isWikilink(in: result) }
        guard actual.compactMap(\.target) == expected else { throw WorkspaceFileError.invalidPath }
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

    private func wikilink(_ raw: String, from note: Note) throws -> String? {
        let value = raw.trimmingCharacters(in: .whitespaces)
        if value.isExplicitRelative {
            let stem = raw.prefix { $0 != "#" && $0 != "?" }
            let name = stem.trimmingCharacters(in: .whitespaces)
            return try relativeWiki(name, from: note).map { $0 + raw.dropFirst(stem.count) }
        }
        let reference = DocumentReference(value, wiki: original.library)
        guard !reference.path.isEmpty, let old = wikiSource(reference),
              let target = try wikiDestination(old, reference: reference, from: note) else { return nil }
        return target + raw.drop(while: \.isWhitespace).dropFirst(reference.path.count)
    }

    private func relativeWiki(_ name: String, from note: Note) throws -> String? {
        let file = resolvedFile(name, from: note.path, in: filePaths)
        guard let old = original.bodyTarget(name, from: note.path)?.path ?? file,
              moved[old] != nil || moved[note.path] != nil else { return nil }
        let destination = moved[old] ?? old
        let origin = moved[note.path] ?? note.path
        let explicit = try relativeSpelling(of: destination, from: origin)
        guard !name.isMarkdownPath, destination.isMarkdownPath,
              projected.bodyTarget(explicit.stem, from: origin)?.path == destination else { return explicit }
        return explicit.stem
    }

    private func relativeSpelling(of destination: String, from origin: String) throws -> String {
        let path = VaultLinkOrigin(origin).relativePath(to: destination).escapedWikiPath
        let explicit = path.isExplicitRelative ? path : "./" + path
        let resolved = projected.bodyTarget(explicit, from: origin)?.path
            ?? AssetReference.candidates(for: explicit, from: origin).first(where: projectedPaths.contains)
        guard resolved == destination else { throw WorkspaceFileError.invalidPath }
        return explicit
    }

    private typealias WikiSource = (path: String, prefix: String)

    private func wikiSource(_ reference: DocumentReference) -> WikiSource? {
        let name = reference.path.trimmingCharacters(in: .whitespaces)
        let local = original.localPath(name)
        let prefix = String(name.dropLast(local.count))
        if let resolved = reference.wikiNote(in: original) {
            let scoped = !prefix.isEmpty && !name.contains("#") && original.library.resolve(name) == nil
            return (resolved.path, scoped ? prefix : "")
        }
        if let asset = wikiAsset(name) { return (asset, "") }
        guard !prefix.isEmpty, let asset = wikiAsset(local) else { return nil }
        return (asset, prefix)
    }

    private func wikiAsset(_ name: String) -> String? {
        let paths = AssetReference.candidates(for: name.navigationTarget(wiki: true), from: nil)
        guard let asset = paths.first(where: filePaths.contains), !asset.isMarkdownPath,
              let index = filePaths.firstIndex(of: asset) else { return nil }
        return filePaths[index]
    }

    private func wikiDestination(_ old: WikiSource, reference: DocumentReference, from note: Note) throws -> String? {
        let path = moved[old.path] ?? old.path
        let origin = moved[note.path] ?? note.path
        if projected.library[path] != nil {
            let destination = WikiDestination(path: path, prefix: old.prefix)
            if old.path == path, destination.matches(reference.path, reference: reference, in: projected) { return nil }
            let names = destination.spellings(matching: reference)
            if let match = names.first(where: { destination.matches($0, reference: reference, in: projected) }) {
                return match
            }
            return try relativeSpelling(of: path, from: origin)
        }
        guard old.path != path else { return nil }
        let destination = WikiDestination(path: path, prefix: old.prefix)
        return try assetSpelling(for: destination, reference: reference, from: origin)
    }

    private func assetSpelling(for destination: WikiDestination, reference: DocumentReference,
                               from origin: String) throws -> String {
        let name = destination.path.escapedWikiPath
        let target = (name + reference.suffix).navigationTarget(wiki: true)
        let assets = AssetReference.candidates(for: target, from: origin)
        guard assets.first(where: projectedPaths.contains) == destination.path,
              projected.destinationForReading(target, from: origin) == nil else {
            return try relativeSpelling(of: destination.path, from: origin)
        }
        let scoped = destination.prefix + name
        if projectedPaths.contains(destination.prefix + destination.path) || projected.resolve(scoped) != nil {
            return name
        }
        return scoped
    }

    private func resolvedFile(_ encoded: String, from source: String, in paths: Set<String>) -> String? {
        if encoded.hasPrefix("/"), let path = encoded.removingPercentEncoding,
           let absolute = absolute(path), paths.contains(absolute) { return absolute }
        return AssetReference.candidates(for: encoded, from: source).first(where: paths.contains)
    }

    private func relocated(_ link: MarkdownPath, from note: Note) throws -> String? {
        let file = resolvedFile(link.encoded, from: note.path, in: filePaths)
        guard let old = link.target(link.encoded, file: file, in: original, from: note.path) else { return nil }
        let destination = moved[old] ?? old
        let newOrigin = moved[note.path] ?? note.path
        // A new sibling can shadow a root fallback without moving either
        // endpoint. Keep a working title or untouched path byte-for-byte.
        let current = projectedTarget(link.encoded, link: link, from: newOrigin)
        let unchanged = destination == old && newOrigin == note.path
        if current == destination, file != old || unchanged { return nil }
        let relative = link.rebased(to: destination, from: VaultLinkOrigin(newOrigin))
        if current == destination, relative == link.decoded { return nil }
        return try verifiedPath(relative, link: link, to: destination, from: newOrigin)
    }

    private func projectedTarget(_ path: String, link: MarkdownPath, from origin: String) -> String? {
        let file = resolvedFile(path, from: origin, in: projectedPaths)
        return link.target(path, file: file, in: projected, from: origin)
    }

    private func verifiedPath(_ relative: String, link: MarkdownPath,
                              to destination: String, from origin: String) throws -> String {
        let allowed = CharacterSet.urlPathAllowed.subtracting(CharacterSet(charactersIn: "()#?%"))
        guard let encoded = relative.addingPercentEncoding(withAllowedCharacters: allowed) else {
            throw WorkspaceFileError.invalidPath
        }
        if projectedTarget(encoded, link: link, from: origin) == destination { return encoded }
        let explicit = "./" + encoded
        guard !encoded.isExplicitRelative, !encoded.hasPrefix("/"),
              projectedTarget(explicit, link: link, from: origin) == destination else {
            throw WorkspaceFileError.invalidPath
        }
        return explicit
    }

    private func absolute(_ path: String) -> String? {
        var parts = [Substring]()
        for part in path.split(separator: "/") where part != "." {
            if part == ".." {
                guard parts.popLast() != nil else { return nil }
            } else {
                parts.append(part)
            }
        }
        return parts.joined(separator: "/")
    }
}

private struct WikiDestination {
    let path: String
    let prefix: String

    func matches(_ name: String, reference: DocumentReference, in links: NeighborhoodLinks) -> Bool {
        let check = DocumentReference(name + reference.suffix, wiki: links.library)
        return check.suffix == reference.suffix && check.wikiNote(in: links)?.path == path
    }

    func spellings(matching reference: DocumentReference) -> [String] {
        let stem = shortName(matching: reference)
        var names = [stem]
        if !prefix.isEmpty { names.insert(prefix + stem, at: 0) }
        if stem != path { names.append(path) }
        return names.map { $0.wikiSpelling(matching: reference) }
    }

    private func shortName(matching reference: DocumentReference) -> String {
        let literal = reference.path.contains("%23") || reference.path.contains("#")
        return literal && reference.path.isMarkdownPath ? path : path.stem
    }
}

private extension String {
    var isExplicitRelative: Bool { hasPrefix("./") || hasPrefix("../") }

    func wikiSpelling(matching reference: DocumentReference) -> String {
        if contains("#"), !reference.path.contains("#") { return escapedWikiPath }
        return contains(where: { "[]|?%`".contains($0) }) ? escapedWikiPath : self
    }

    // Keep spaces and Unicode legible while protecting the path from wiki
    // markup and the percent-decoding performed by relative navigation.
    var escapedWikiPath: String {
        replacingOccurrences(of: "%", with: "%25")
            .replacingOccurrences(of: "#", with: "%23")
            .replacingOccurrences(of: "?", with: "%3F")
            .replacingOccurrences(of: "|", with: "%7C")
            .replacingOccurrences(of: "[", with: "%5B")
            .replacingOccurrences(of: "]", with: "%5D")
            .replacingOccurrences(of: "`", with: "%60")
    }
}

/// Replace just the path in the source token, preserving any brackets,
/// query, fragment, title and the surrounding YAML quoting.
private struct MarkdownPath {
    let range: NSRange
    let encoded: String
    let decoded: String
    private let image: Bool
    private let query: String

    // The editor tries a note before a file for a regular link, but image
    // embeds always use the asset inventory. Explicit ./ avoids title lookup.
    func target(_ path: String, file: String?, in links: NeighborhoodLinks, from origin: String) -> String? {
        guard !image, file?.isMarkdownPath != true,
              !AssetReference.candidates(for: path, from: origin).isEmpty else { return file }
        return links.resolveDocument(path + query, from: origin)?.path ?? file
    }

    func rebased(to destination: String, from origin: VaultLinkOrigin) -> String {
        if decoded.hasPrefix("/") { return "/" + destination }
        if decoded.hasPrefix("attachments/"), destination.hasPrefix("attachments/") { return destination }
        let explicit = decoded.isExplicitRelative && !destination.isMarkdownPath
        return origin.relativePath(to: destination, explicit: explicit)
    }

    init?(_ token: MarkdownToken, quoting: LinkQuoting, source: NSString) {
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
        query = String(target.dropFirst(stem.count).prefix { $0 != "#" })
        image = token.range.location > 0 && source.character(at: token.range.location - 1) == 33
    }
}
