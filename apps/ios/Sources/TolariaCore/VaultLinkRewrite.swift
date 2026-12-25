import Foundation

/// Resolve against the old inventory, then remap both ends before computing a new relative destination.
struct VaultLinkRewrite {
    let catalog: VaultOperationCatalog
    let moved: [String: String]
    private let library: Library

    init(catalog: VaultOperationCatalog, moved: [String: String]) {
        self.catalog = catalog
        self.moved = moved
        library = Library(notes: catalog.files.keys.compactMap(catalog.note))
    }

    func edits() -> [VaultRevision] {
        library.notes.compactMap { note in
            let rewritten = replacingLinks(in: note)
            guard !rewritten.utf8.elementsEqual(note.source.utf8) else { return nil }
            return VaultRevision(note: note, content: rewritten, path: moved[note.path] ?? note.path)
        }
    }

    private func replacingLinks(in note: Note) -> String {
        let source = note.source as NSString
        let result = NSMutableString(string: note.source)
        let tokens = MarkdownSyntax.tokens(in: note.source)
        let links = tokens.filter { $0.kind == .link } + unlabeledMedia(note, excluding: tokens)
        for token in links.sorted(by: { $0.range.location > $1.range.location }) {
            guard let target = token.target, !escaped(token.range.location, source) else { continue }
            let wiki = source.substring(with: token.range).hasPrefix("[[")
            let length = target.utf16.count
            let start = wiki ? token.range.location + 2 : NSMaxRange(token.range) - 1 - length
            let replacement = wiki ? wikilink(token, from: note) : markdown(token, from: note)
            if let replacement {
                result.replaceCharacters(in: NSRange(location: start, length: length), with: replacement)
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

    private func wikilink(_ token: MarkdownToken, from note: Note) -> String? {
        guard let raw = token.target else { return nil }
        let stem = raw.prefix { $0 != "#" }
        let name = stem.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return nil }
        let prefix = aliasPrefix(name)
        let local = String(name.dropFirst(prefix.count))
        guard let old = resolved(local, from: note), let replacement = moved[old] else { return nil }
        return prefix + replacement.stem + String(raw.dropFirst(stem.count))
    }

    private func aliasPrefix(_ target: String) -> String {
        guard let alias = catalog.alias, !alias.isEmpty,
              target.lowercased().hasPrefix(alias.lowercased() + "/") else { return "" }
        return String(target.prefix(alias.count + 1))
    }

    private func resolved(_ target: String, from note: Note) -> String? {
        if catalog.files[target] != nil { return target }
        if target.hasPrefix("./") || target.hasPrefix("../") {
            guard let path = absolute(target, from: note) else { return nil }
            return catalog.files[path] != nil ? path : library.resolve(path)?.path
        }
        return library.resolve(target)?.path
    }

    private func markdown(_ token: MarkdownToken, from note: Note) -> String? {
        guard let raw = token.target else { return nil }
        let stem = raw.prefix { $0 != "#" && $0 != "?" }
        let bracketed = stem.hasPrefix("<") && stem.hasSuffix(">")
        let encoded = bracketed ? String(stem.dropFirst().dropLast()) : String(stem)
        guard let escaped = relocated(encoded, from: note) else { return nil }
        return (bracketed ? "<" + escaped + ">" : escaped) + String(raw.dropFirst(stem.count))
    }

    private func resolvedFile(_ path: String, from note: Note) -> String? {
        guard !path.isEmpty, !path.contains(":"), let old = absolute(path, from: note),
              catalog.files[old] != nil else { return nil }
        return old
    }

    private func relocated(_ encoded: String, from note: Note) -> String? {
        guard let path = encoded.removingPercentEncoding, let old = resolvedFile(path, from: note) else { return nil }
        let destination = moved[old] ?? old
        let newOrigin = moved[note.path] ?? note.path
        guard destination != old || newOrigin != note.path else { return nil }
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
        return String(repeating: "../", count: source.count) + path.joined(separator: "/")
    }
}
