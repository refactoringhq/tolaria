import Foundation

struct DocumentDestination {
    let note: Note
    let fragment: String?

    init(_ note: Note, fragment: String? = nil) {
        self.note = note
        self.fragment = fragment?.isEmpty == false ? fragment : nil
    }
}

extension NeighborhoodLinks {
    func destinationForReading(_ link: String, from source: String) -> DocumentDestination? {
        let wiki = link.hasPrefix("[[") && link.hasSuffix("]]")
        let raw = wiki ? String(link.dropFirst(2).dropLast(2).prefix { $0 != "|" }) : link
        let target = raw.trimmingCharacters(in: .whitespaces)
        guard !target.isEmpty, target != "#" else { return nil }
        let reference = DocumentReference(target, wiki: wiki ? library : nil)
        let note: Note?
        if reference.path.isEmpty {
            note = library[source]
        } else {
            note = wiki ? reference.wikiNote(in: self) : resolveDocument(reference.path, from: source)
        }
        return note.map { DocumentDestination($0, fragment: reference.fragment) }
    }
}

/// Navigation and moves must agree on which hash belongs to a filename.
/// Keep the serialized suffix intact for the rewriter. Only the reader decodes it.
struct DocumentReference {
    let path: String
    let suffix: String

    var fragment: String? {
        let value = String(suffix.dropFirst())
        return value.removingPercentEncoding ?? value
    }

    init(_ target: String, wiki: Library?) {
        let end = Self.pathEnd(in: target, wiki: wiki)
        path = String(target[..<end])
        suffix = String(target[end...])
    }

    private static func pathEnd(in target: String, wiki: Library?) -> String.Index {
        guard let first = target.firstIndex(of: "#") else { return target.endIndex }
        guard let wiki, first != target.startIndex else { return first }
        if exact(target, in: wiki) != nil { return target.endIndex }
        guard let last = target.lastIndex(of: "#"), last != first,
              exact(String(target[..<last]), in: wiki) != nil else { return first }
        return last
    }

    private static func exact(_ path: String, in library: Library) -> Note? {
        library[path] ?? library[path + ".md"] ?? library[path + ".markdown"]
    }

    func wikiNote(in links: NeighborhoodLinks) -> Note? {
        if path.contains("#") { return Self.exact(path, in: links.library) }
        if let direct = links.resolve(path) { return direct }
        guard let decoded = path.removingPercentEncoding, decoded != path,
              !path.lowercased().contains("%2f"), NoteLink(vault: "link", path: decoded) != nil else { return nil }
        // LibraryTarget strips # from a title. A decoded literal hash must never fall back to a shorter name.
        if decoded.contains("#") { return Self.exact(decoded, in: links.library) }
        return links.resolve(decoded)
    }
}
